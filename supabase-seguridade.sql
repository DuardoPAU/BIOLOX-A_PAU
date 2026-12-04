-- XOGO PAU · seguridade do ranking. Pégao enteiro en Supabase > SQL Editor > Run.
-- Se a túa táboa se chama "Ranking" (con maiúscula), primeiro executa: alter table "Ranking" rename to ranking;
alter table public.ranking add column if not exists avatar text;
alter table public.ranking add column if not exists owner text;
alter table public.ranking add column if not exists updated_at timestamptz default now();

alter table public.ranking enable row level security;
drop policy if exists "lectura publica" on public.ranking;
create policy "lectura publica" on public.ranking for select using (true);

-- A xente anónima só pode LER as columnas públicas e non pode escribir nin borrar directamente.
revoke all on public.ranking from anon, authenticated;
grant select (name,xp,insignias,reliquias,avatar) on public.ranking to anon, authenticated;

create or replace function public.submit_score(p_name text,p_token text,p_xp int,p_ins int,p_rel int,p_avatar text)
returns void language plpgsql security definer set search_path=public as $$
declare r public.ranking%rowtype; maxgain int;
begin
  p_name:=trim(p_name);
  if length(p_name) not between 2 and 20 then raise exception 'nome invalido'; end if;
  if length(coalesce(p_token,''))<16 then raise exception 'token invalido'; end if;
  if p_xp<0 or p_xp>150000 or p_ins not between 1 and 8 or p_rel not between 0 and 35 then raise exception 'valores invalidos'; end if;
  select * into r from public.ranking where lower(name)=lower(p_name) limit 1 for update;
  if not found then
    if p_xp>10000 then raise exception 'xp inicial demasiado alto'; end if;
    insert into public.ranking(name,xp,insignias,reliquias,avatar,owner,updated_at) values(p_name,p_xp,p_ins,p_rel,left(p_avatar,30),p_token,now());
  else
    if r.owner is not null and r.owner<>p_token then raise exception 'nome ocupado'; end if;
    -- límite de ganancia: 300 XP + 25 XP por segundo desde o último gardado
    maxgain:=300+25*greatest(0,extract(epoch from (now()-coalesce(r.updated_at,now()-interval '1 day')))::int);
    update public.ranking set
      xp=greatest(coalesce(r.xp,0),least(p_xp,coalesce(r.xp,0)+maxgain)),
      insignias=greatest(coalesce(r.insignias,1),p_ins),
      reliquias=greatest(coalesce(r.reliquias,0),p_rel),
      avatar=left(p_avatar,30), owner=p_token, updated_at=now()
    where id=r.id;
  end if;
end $$;
revoke all on function public.submit_score(text,text,int,int,int,text) from public;
grant execute on function public.submit_score(text,text,int,int,int,text) to anon, authenticated;
