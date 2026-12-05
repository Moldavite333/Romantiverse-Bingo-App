-- Keep private browser ownership separate from the public, ranked projection.
create table public.cheese_tray_nicknames (
 player_hash text primary key,
 nickname text not null check (nickname ~ '^[A-Za-z0-9][A-Za-z0-9 _.-]{1,23}$'),
 nickname_key text generated always as (lower(regexp_replace(btrim(nickname), ' +', ' ', 'g'))) stored unique
);
alter table public.cheese_tray_nicknames enable row level security;
revoke all on table public.cheese_tray_nicknames from public, anon, authenticated;

-- Preserve score rows and their latest public labels. A historical collision
-- stops the migration so ownership can be resolved without erasing either score.
insert into public.cheese_tray_nicknames (player_hash, nickname)
select distinct on (player_hash) player_hash, regexp_replace(btrim(nickname), ' +', ' ', 'g')
from public.cheese_tray_scores
order by player_hash, created_at desc, id desc;

create function public.cheese_tray_save(
 p_device text, p_nickname text, p_movie_key text, p_movie_title text,
 p_marked integer[], p_free boolean default true
)
returns jsonb
language plpgsql security definer set search_path = ''
as $function$
declare
 v_nickname text := regexp_replace(btrim(p_nickname), ' +', ' ', 'g');
 v_player_hash text;
 v_saved_nickname text;
 v_marks integer[];
 v_lines integer;
 v_best_lines integer;
begin
 if p_device is null or p_device !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
    or v_nickname is null or v_nickname !~ '^[A-Za-z0-9][A-Za-z0-9 _.-]{1,23}$'
    or p_movie_key is null or length(btrim(p_movie_key)) not between 1 and 160
    or p_movie_title is null or length(btrim(p_movie_title)) not between 1 and 160
 then raise exception 'Invalid player or movie'; end if;

 if p_marked is null or cardinality(p_marked)>25
    or exists(select 1 from unnest(p_marked) as x where x is null or x<0 or x>24)
 then raise exception 'Invalid marks'; end if;

 v_player_hash := encode(extensions.digest(p_device,'sha256'),'hex');
 insert into public.cheese_tray_nicknames(player_hash,nickname) values (v_player_hash,v_nickname)
 on conflict do nothing;

 select nickname into v_saved_nickname
 from public.cheese_tray_nicknames where player_hash=v_player_hash;

 if v_saved_nickname is null then
  raise exception 'That nickname is taken. Choose another one.';
 end if;
 if lower(v_saved_nickname) <> lower(v_nickname) then
  raise exception 'This browser already has a Cheese Tray nickname. Use the nickname you saved before.';
 end if;

 select coalesce(array_agg(distinct x order by x),array[]::integer[])
 into v_marks from unnest(p_marked) as x;
 if coalesce(p_free,false) and not 12=any(v_marks) then
  v_marks:=array_append(v_marks,12);
 end if;

 select count(*) into v_lines
 from (
  select array[i*5,i*5+1,i*5+2,i*5+3,i*5+4] as squares from generate_series(0,4) as i
  union all
  select array[i,i+5,i+10,i+15,i+20] from generate_series(0,4) as i
  union all select array[0,6,12,18,24]
  union all select array[4,8,12,16,20]
 ) as lines
 where v_marks @> lines.squares;

 if v_lines=0 then
  select line_count into v_best_lines from public.cheese_tray_scores
   where player_hash=v_player_hash and movie_key=lower(btrim(p_movie_key));
 else
  insert into public.cheese_tray_scores as scores
   (player_hash,nickname,movie_key,movie_title,marked,has_free,line_count,week_start)
  values
   (v_player_hash,v_saved_nickname,lower(btrim(p_movie_key)),btrim(p_movie_title),
    v_marks,coalesce(p_free,false),v_lines,(date_trunc('week',now() at time zone 'UTC'))::date)
  on conflict (player_hash,movie_key) do update set
   line_count=excluded.line_count,
   marked=excluded.marked,
   has_free=excluded.has_free
  where excluded.line_count>scores.line_count
  returning line_count into v_best_lines;

  if v_best_lines is null then
   select line_count into v_best_lines from public.cheese_tray_scores
    where player_hash=v_player_hash and movie_key=lower(btrim(p_movie_key));
  end if;
 end if;

 return jsonb_build_object('nickname',v_saved_nickname,
  'saved_lines',v_lines,'lines',coalesce(v_best_lines,0),'points',coalesce(v_best_lines,0)*100);
end
$function$;

revoke execute on function public.cheese_tray_save(text,text,text,text,integer[],boolean) from public;
grant execute on function public.cheese_tray_save(text,text,text,text,integer[],boolean)
 to anon,authenticated,service_role;

-- Cached older clients still use the same nickname and score rules.
create or replace function public.cheese_tray_submit(
 p_device text, p_nickname text, p_movie_key text, p_movie_title text,
 p_marked integer[], p_free boolean default true
)
returns jsonb
language plpgsql security definer set search_path = ''
as $function$
declare
 v_save jsonb;
begin
 v_save:=public.cheese_tray_save(p_device,p_nickname,p_movie_key,p_movie_title,p_marked,p_free);
 if (v_save->>'saved_lines')::integer=0 then
  raise exception 'Complete a Bingo line first';
 end if;
 return jsonb_build_object('lines',v_save->'lines','points',v_save->'points');
end
$function$;

create or replace function public.cheese_tray_top(
 p_period text default 'all', p_limit integer default 10
)
returns table(nickname text,points bigint,lines bigint,movies bigint,rank bigint)
language sql stable security definer set search_path = ''
as $function$
 with sums as (
  select names.nickname,coalesce(sum(scores.line_count*100),0)::bigint points,
         coalesce(sum(scores.line_count),0)::bigint lines,count(scores.id)::bigint movies
  from public.cheese_tray_nicknames as names
  left join public.cheese_tray_scores as scores on scores.player_hash=names.player_hash
   and (p_period='all' or scores.week_start=(date_trunc('week',now() at time zone 'UTC'))::date)
  group by names.player_hash,names.nickname
  having p_period='all' or count(scores.id)>0
 ), ranked as (
  select nickname,points,lines,movies,
         row_number() over(order by points desc,movies desc,nickname asc)::bigint rank
  from sums
 )
 select nickname,points,lines,movies,rank from ranked
 where rank<=least(greatest(coalesce(p_limit,10),1),10)
 order by rank
$function$;
