import {createMovieChatHandler} from './handler.mjs';
Deno.serve(createMovieChatHandler({base:Deno.env.get('SUPABASE_URL')||'',service:Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||''}));
