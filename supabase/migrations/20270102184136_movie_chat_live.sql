-- Dark launch: only explicitly approved test Auth user IDs may access chat
-- until the release flag is separately enabled. No public chat on migration.
set local lock_timeout = '2s';
create table public.movie_chat_access (
 user_id uuid primary key,
 enabled boolean not null default false
);
alter table public.movie_chat_access enable row level security;
revoke all on public.movie_chat_access from public,anon,authenticated;
grant select on public.movie_chat_access to authenticated;
grant all on public.movie_chat_access to service_role;
insert into public.movie_chat_access(user_id,enabled) values('00000000-0000-0000-0000-000000000000',false);
create policy movie_chat_access_own on public.movie_chat_access for select to authenticated
 using (user_id=(select auth.uid()) or user_id='00000000-0000-0000-0000-000000000000');
create function public.movie_chat_allowed(p_user uuid) returns boolean language sql stable security invoker set search_path='' as $$
 select p_user is not null and exists(select 1 from public.movie_chat_access where enabled and user_id in (p_user,'00000000-0000-0000-0000-000000000000'::uuid))
$$;
revoke execute on function public.movie_chat_allowed(uuid) from public,anon,authenticated;
grant execute on function public.movie_chat_allowed(uuid) to service_role,authenticated;

-- Additive, opt-in movie chat. Not applied to production until staging verification.
-- The Edge endpoint authenticates an anonymous Auth JWT and calls these invoker
-- functions using the service role; no exposed mutation function is callable by players.
create table public.movie_chat_members (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null,
 movie_key text not null check (char_length(movie_key) between 8 and 216),
 nickname text not null check (char_length(nickname) between 1 and 32),
 player_id uuid references public.live_players(id) on delete set null,
 announce_enabled boolean not null default false,
 expires_at timestamptz not null default now()+interval '12 hours',
 unique(user_id,movie_key)
);
create table public.movie_chat_messages (
 id uuid primary key default gen_random_uuid(),
 movie_key text not null,
 author_id uuid not null references public.movie_chat_members(id) on delete cascade,
 author text not null,
 kind text not null check(kind in ('user','bingo')),
 body text not null check(char_length(body) between 1 and 300),
 celebration jsonb,
 verified boolean not null default false,
 request_id uuid not null,
 created_at timestamptz not null default clock_timestamp(),
 hidden boolean not null default false,
 unique(author_id,request_id)
);
create index movie_chat_history_idx on public.movie_chat_messages(movie_key,created_at desc,id desc) where not hidden;
create index movie_chat_rate_idx on public.movie_chat_messages(author_id,created_at desc) where kind='user';
create table public.movie_chat_reports (
 message_id uuid references public.movie_chat_messages(id) on delete cascade,
 reporter_id uuid references public.movie_chat_members(id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key(message_id,reporter_id)
);
create table public.movie_chat_win_ledger (
 player_id uuid primary key references public.live_players(id) on delete cascade,
 member_id uuid not null references public.movie_chat_members(id) on delete cascade,
 seen_mask integer not null default 0 check(seen_mask between 0 and 4095),
 blackout boolean not null default false,
 enabled boolean not null default false
);
alter table public.movie_chat_members enable row level security;
alter table public.movie_chat_messages enable row level security;
alter table public.movie_chat_reports enable row level security;
alter table public.movie_chat_win_ledger enable row level security;
revoke all on public.movie_chat_members,public.movie_chat_messages,public.movie_chat_reports,public.movie_chat_win_ledger from public,anon,authenticated;
grant select on public.movie_chat_members,public.movie_chat_messages to authenticated;
grant all on public.movie_chat_members,public.movie_chat_messages,public.movie_chat_reports,public.movie_chat_win_ledger to service_role;
create policy movie_chat_own_membership on public.movie_chat_members for select to authenticated using (user_id=(select auth.uid()) and expires_at>now() and public.movie_chat_allowed((select auth.uid())));
create policy movie_chat_member_read on public.movie_chat_messages for select to authenticated
 using (not hidden and public.movie_chat_allowed((select auth.uid())) and created_at>now()-interval '24 hours' and exists(select 1 from public.movie_chat_members m where m.movie_key=movie_chat_messages.movie_key and m.user_id=(select auth.uid()) and m.expires_at>now()));

create function public.movie_chat_key(p_title text,p_year integer) returns text language sql immutable security invoker set search_path='' as $$
 select case when p_year between 1900 and 2100 and char_length(btrim(p_title)) between 1 and 200
 then lower(regexp_replace(btrim(normalize(p_title,NFKC)),'[[:space:]]+',' ','g'))||' ('||p_year||')' end
$$;
create function public.movie_chat_mask(p_marked integer[],p_free boolean) returns integer language sql immutable security invoker set search_path='' as $$
 select coalesce(sum(1 << (ordinality::integer-1)),0)::integer
 from unnest(array['0,1,2,3,4','5,6,7,8,9','10,11,12,13,14','15,16,17,18,19','20,21,22,23,24','0,5,10,15,20','1,6,11,16,21','2,7,12,17,22','3,8,13,18,23','4,9,14,19,24','0,6,12,18,24','4,8,12,16,20']) with ordinality as line(squares,ordinality)
 where string_to_array(squares,',')::integer[] <@ (case when p_free then p_marked||12 else p_marked end)
$$;
create function public.movie_chat_join(p_user uuid,p_title text,p_year integer,p_name text,p_code text,p_token_hash text,p_announce boolean)
 returns jsonb language plpgsql security invoker set search_path='' as $$
declare k text; n text; player public.live_players; room public.live_rooms; m public.movie_chat_members;
begin
 if p_user is null then raise exception 'Authentication required'; end if;
 if not public.movie_chat_allowed(p_user) then raise exception 'Chat is in private testing'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_user::text,0));
 if p_code is not null then
  select r.* into room from public.live_rooms r where r.code=p_code and r.expires_at>now();
  if not found then raise exception 'Room not found or expired'; end if;
  select p.* into player from public.live_players p where p.room_id=room.id and p.token_hash=p_token_hash;
  if not found then raise exception 'Invalid player session'; end if;
  k:=public.movie_chat_key(room.movie_title,room.release_year);n:=btrim(player.name);
 else
  k:=public.movie_chat_key(p_title,p_year);n:=btrim(p_name);
 end if;
 if k is null or n is null or char_length(n) not between 1 and 32 or n ~ '[[:cntrl:]<>]' or lower(n) in ('admin','moderator','system','cheese louise','nick and jenny') then raise exception 'Invalid movie or nickname'; end if;
 if not exists(select 1 from public.movie_chat_members where user_id=p_user and movie_key=k) and (select count(*) from public.movie_chat_members where user_id=p_user and expires_at>now())>=8 then raise exception 'Too many active movie chats'; end if;
 insert into public.movie_chat_members(user_id,movie_key,nickname,player_id,announce_enabled)
 values(p_user,k,n,player.id,p_announce) on conflict(user_id,movie_key) do update set nickname=excluded.nickname,player_id=excluded.player_id,announce_enabled=excluded.announce_enabled,expires_at=now()+interval '12 hours'
 returning * into m;
 if player.id is not null then
  insert into public.movie_chat_win_ledger(player_id,member_id,seen_mask,blackout,enabled)
  values(player.id,m.id,public.movie_chat_mask(player.marked,player.free_center),public.movie_chat_mask(player.marked,player.free_center)=4095,p_announce)
  on conflict(player_id) do update set member_id=excluded.member_id,seen_mask=movie_chat_win_ledger.seen_mask|excluded.seen_mask,blackout=movie_chat_win_ledger.blackout or excluded.blackout,enabled=excluded.enabled;
 end if;
 return jsonb_build_object('id',m.id,'movieKey',k,'nickname',n,'shared',player.id is not null);
end $$;
create function public.movie_chat_send(p_user uuid,p_member uuid,p_request uuid,p_body text) returns jsonb language plpgsql security invoker set search_path='' as $$
declare m public.movie_chat_members; found_message public.movie_chat_messages; clean text;
begin
 if p_user is null or p_request is null then raise exception 'Authentication required'; end if;
 if not public.movie_chat_allowed(p_user) then raise exception 'Chat is in private testing'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_user::text,0));
 select * into m from public.movie_chat_members where id=p_member and user_id=p_user and expires_at>now();
 if not found then raise exception 'Join chat first'; end if;
 select * into found_message from public.movie_chat_messages where author_id=m.id and request_id=p_request;
 if found then return to_jsonb(found_message); end if;
 clean:=btrim(normalize(p_body,NFC));
 if clean is null or char_length(clean) not between 1 and 300 or clean ~ '[[:cntrl:]\u202A-\u202E\u2066-\u2069]' or clean ~* '(https?://|www\.)' then raise exception 'Use 1–300 plain text characters without links'; end if;
 if (select count(*) from public.movie_chat_messages msg join public.movie_chat_members mem on mem.id=msg.author_id where mem.user_id=p_user and msg.kind='user' and msg.created_at>now()-interval '10 seconds')>=3
 or (select count(*) from public.movie_chat_messages msg join public.movie_chat_members mem on mem.id=msg.author_id where mem.user_id=p_user and msg.kind='user' and msg.created_at>now()-interval '1 minute')>=20 then raise exception 'Chat cooldown'; end if;
 insert into public.movie_chat_messages(movie_key,author_id,author,kind,body,request_id) values(m.movie_key,m.id,m.nickname,'user',clean,p_request) returning * into found_message;
 return to_jsonb(found_message);
end $$;
create function public.movie_chat_report(p_user uuid,p_member uuid,p_message uuid) returns boolean language plpgsql security invoker set search_path='' as $$
declare m public.movie_chat_members;
begin
 if not public.movie_chat_allowed(p_user) then raise exception 'Chat is in private testing'; end if;
 select * into m from public.movie_chat_members where id=p_member and user_id=p_user and expires_at>now();
 if not found or not exists(select 1 from public.movie_chat_messages where id=p_message and movie_key=m.movie_key and author_id<>m.id and not hidden) then raise exception 'Message unavailable'; end if;
 insert into public.movie_chat_reports(message_id,reporter_id) values(p_message,m.id) on conflict do nothing;
 return true;
end $$;
-- Detect newly persisted lines directly from server-owned marks. An isolated
-- exception block means chat errors cannot roll back an existing game mark.
create function public.movie_chat_on_mark() returns trigger language plpgsql security invoker set search_path='' as $$
declare l public.movie_chat_win_ledger; m public.movie_chat_members; mask integer; fresh integer; n integer; black boolean; first_win boolean; message text;
begin
 if new.marked is not distinct from old.marked then return new; end if;
 select * into l from public.movie_chat_win_ledger where player_id=new.id for update;
 if not found then return new; end if;
 mask:=public.movie_chat_mask(new.marked,new.free_center);fresh:=mask & ~l.seen_mask;black:=mask=4095 and not l.blackout;first_win:=l.seen_mask=0;
 update public.movie_chat_win_ledger set seen_mask=seen_mask|mask,blackout=blackout or black where player_id=new.id;
 if not l.enabled or (fresh=0 and not black) then return new; end if;
 select * into m from public.movie_chat_members where id=l.member_id and player_id=new.id and expires_at>now();
 if not found or not public.movie_chat_allowed(m.user_id) then return new; end if;
 n:=bit_count(fresh::bit(12));
 message:=case when black then 'Achieved a Cheesy Blackout!' when n>1 then 'Just scored '||n||case when first_win then '' else ' more' end||' Bingos!' when first_win then 'Just got BINGO!' else 'Just got another BINGO!' end;
 insert into public.movie_chat_messages(movie_key,author_id,author,kind,body,celebration,verified,request_id)
 values(m.movie_key,m.id,m.nickname,'bingo',message,jsonb_build_object('count',n,'blackout',black,'first',first_win),true,gen_random_uuid());
 return new;
exception when others then
 raise warning 'Movie chat celebration skipped: %',sqlstate;
 return new;
end $$;
create trigger movie_chat_persisted_mark after update of marked on public.live_players for each row execute function public.movie_chat_on_mark();
revoke execute on function public.movie_chat_key(text,integer),public.movie_chat_mask(integer[],boolean),public.movie_chat_join(uuid,text,integer,text,text,text,boolean),public.movie_chat_send(uuid,uuid,uuid,text),public.movie_chat_report(uuid,uuid,uuid),public.movie_chat_on_mark() from public,anon,authenticated;
grant execute on function public.movie_chat_key(text,integer),public.movie_chat_mask(integer[],boolean),public.movie_chat_join(uuid,text,integer,text,text,text,boolean),public.movie_chat_send(uuid,uuid,uuid,text),public.movie_chat_report(uuid,uuid,uuid),public.movie_chat_on_mark() to service_role;
alter publication supabase_realtime add table public.movie_chat_messages;
create function public.movie_chat_leave(p_user uuid,p_member uuid) returns boolean language plpgsql security invoker set search_path='' as $$
declare m public.movie_chat_members;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_user::text,0));
 select * into m from public.movie_chat_members where id=p_member and user_id=p_user;
 if not found then return false; end if;
 update public.movie_chat_members set expires_at=now(),announce_enabled=false where id=m.id;
 update public.movie_chat_win_ledger set enabled=false where member_id=m.id;
 return true;
end $$;
revoke execute on function public.movie_chat_leave(uuid,uuid) from public,anon,authenticated;
grant execute on function public.movie_chat_leave(uuid,uuid) to service_role;

create table public.movie_chat_solo_ledger (
 member_id uuid references public.movie_chat_members(id) on delete cascade,
 card_nonce uuid,
 seen_mask integer not null default 0 check(seen_mask between 0 and 4095),
 blackout boolean not null default false,
 primary key(member_id,card_nonce)
);
alter table public.movie_chat_solo_ledger enable row level security;
revoke all on public.movie_chat_solo_ledger from public,anon,authenticated;
grant all on public.movie_chat_solo_ledger to service_role;
create function public.movie_chat_solo_win(p_user uuid,p_member uuid,p_card uuid,p_mask integer,p_blackout boolean) returns boolean language plpgsql security invoker set search_path='' as $$
declare m public.movie_chat_members; l public.movie_chat_solo_ledger; fresh integer; black boolean; n integer; first_win boolean; message text;
begin
 if p_user is null or p_card is null or p_mask not between 0 and 4095 or p_blackout is null then raise exception 'Invalid milestone'; end if;
 if not public.movie_chat_allowed(p_user) then raise exception 'Chat is in private testing'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_user::text,0));
 select * into m from public.movie_chat_members where id=p_member and user_id=p_user and expires_at>now() and player_id is null and announce_enabled;
 if not found then raise exception 'Join chat first'; end if;
 if not exists(select 1 from public.movie_chat_solo_ledger where member_id=m.id and card_nonce=p_card) and (select count(*) from public.movie_chat_solo_ledger where member_id=m.id)>=50 then raise exception 'Too many solo cards'; end if;
 insert into public.movie_chat_solo_ledger(member_id,card_nonce) values(m.id,p_card) on conflict do nothing;
 select * into l from public.movie_chat_solo_ledger where member_id=m.id and card_nonce=p_card for update;
 fresh:=p_mask & ~l.seen_mask;black:=p_blackout and not l.blackout;first_win:=l.seen_mask=0;
 if fresh=0 and not black then return true; end if;
 if (select count(*) from public.movie_chat_messages msg join public.movie_chat_members mem on mem.id=msg.author_id where mem.user_id=p_user and msg.kind='bingo' and not msg.verified and msg.created_at>now()-interval '1 minute')>=13 then raise exception 'Chat cooldown'; end if;
 update public.movie_chat_solo_ledger set seen_mask=seen_mask|p_mask,blackout=blackout or black where member_id=m.id and card_nonce=p_card;
 n:=bit_count(fresh::bit(12));
 message:=case when black then 'Achieved a Cheesy Blackout!' when n>1 then 'Just scored '||n||case when first_win then '' else ' more' end||' Bingos!' when first_win then 'Just got BINGO!' else 'Just got another BINGO!' end;
 insert into public.movie_chat_messages(movie_key,author_id,author,kind,body,celebration,verified,request_id)
 values(m.movie_key,m.id,m.nickname,'bingo',message||' (self-reported solo)',jsonb_build_object('count',n,'blackout',black,'first',first_win),false,gen_random_uuid());
 return true;
end $$;
revoke execute on function public.movie_chat_solo_win(uuid,uuid,uuid,integer,boolean) from public,anon,authenticated;
grant execute on function public.movie_chat_solo_win(uuid,uuid,uuid,integer,boolean) to service_role;
