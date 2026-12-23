-- Review/apply in a verified Supabase project before setting server credentials.
-- No public client access; separate from the existing relay.
begin;
create table if not exists public.cc_secure_profiles (
 account text primary key check (account ~ '^[0-9a-f]{64}$'),
 coins bigint not null default 0 check (coins>=0),
 xp bigint not null default 0 check (xp>=0),
 matches bigint not null default 0, wins bigint not null default 0,
 kills bigint not null default 0, shots bigint not null default 0, hits bigint not null default 0,
 owned integer[] not null default array[0],
 selected integer not null default 0 check (selected between 0 and 3)
);
create table if not exists public.cc_secure_rewards (
 account text not null references public.cc_secure_profiles(account),
 match uuid not null, coins integer not null check(coins between 0 and 220),
 xp integer not null check(xp between 0 and 300), primary key(account,match)
);
alter table public.cc_secure_profiles enable row level security;
alter table public.cc_secure_rewards enable row level security;
revoke all on public.cc_secure_profiles,public.cc_secure_rewards from public,anon,authenticated;
grant select,insert,update on public.cc_secure_profiles,public.cc_secure_rewards to service_role;
create or replace function public.cc_profile_open(p_account text,p_create boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v jsonb;
begin
 if p_create then insert into public.cc_secure_profiles(account) values(p_account) on conflict do nothing; end if;
 select to_jsonb(p)-'account' into v from public.cc_secure_profiles p where account=p_account;
 return v;
end $$;
create or replace function public.cc_profile_purchase(p_account text,p_style integer)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare p public.cc_secure_profiles%rowtype; cost integer;
begin
 if p_style not between 0 and 3 then raise exception 'invalid vehicle'; end if;
 cost := (array[0,600,1200,2000])[p_style+1];
 select * into p from public.cc_secure_profiles where account=p_account for update;
 if not found then raise exception 'unknown profile'; end if;
 if not p_style=any(p.owned) then
   if p.coins<cost then raise exception 'insufficient coins'; end if;
   update public.cc_secure_profiles set coins=coins-cost,owned=array_append(owned,p_style),selected=p_style where account=p_account;
 else update public.cc_secure_profiles set selected=p_style where account=p_account; end if;
 return public.cc_profile_open(p_account,false);
end $$;
create or replace function public.cc_profile_award(p_account text,p_match uuid,p_coins integer,p_xp integer,p_win boolean,p_kills integer,p_shots integer,p_hits integer)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if p_coins not between 0 and 220 or p_xp not between 0 and 300 or least(p_kills,p_shots,p_hits)<0 or p_hits>p_shots then raise exception 'invalid reward'; end if;
 insert into public.cc_secure_rewards(account,match,coins,xp) values(p_account,p_match,p_coins,p_xp) on conflict do nothing;
 if found then
  update public.cc_secure_profiles set coins=coins+p_coins,xp=xp+p_xp,matches=matches+1,
   wins=wins+case when p_win then 1 else 0 end,kills=kills+p_kills,shots=shots+p_shots,hits=hits+p_hits where account=p_account;
 end if;
 return public.cc_profile_open(p_account,false);
end $$;
revoke all on function public.cc_profile_open(text,boolean),public.cc_profile_purchase(text,integer),public.cc_profile_award(text,uuid,integer,integer,boolean,integer,integer,integer) from public,anon,authenticated;
grant execute on function public.cc_profile_open(text,boolean),public.cc_profile_purchase(text,integer),public.cc_profile_award(text,uuid,integer,integer,boolean,integer,integer,integer) to service_role;
commit;
