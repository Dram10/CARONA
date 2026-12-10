-- =====================================================================
-- Caronas Sonhar Acordado: banco de dados
-- Cole este arquivo inteiro no Supabase > SQL Editor e clique em "Run".
-- Pode rodar de novo sem problema: ele não apaga dados.
-- =====================================================================

-- ---------- Tabelas ----------

-- Perfil de cada pessoa (ligado ao login do Supabase)
create table if not exists public.profiles (
  id          uuid primary key references auth.users on delete cascade,
  name        text not null check (char_length(name) between 2 and 80),
  phone       text not null check (phone ~ '^[0-9]{10,13}$'),  -- só números, com DDD
  bairro      text check (char_length(bairro) <= 80),
  is_coord    boolean not null default false,                -- faz parte da coordenação?
  consent_at  timestamptz not null default now(),            -- aceite do uso dos dados (LGPD)
  created_at  timestamptz not null default now()
);
-- Cadastro aprovado pela coordenação? Só quem foi aprovado vê as caronas e os telefones.
alter table public.profiles add column if not exists approved boolean not null default false;
-- Cada celular só pode estar em um cadastro, porque dá para entrar no app pelo celular.
-- (11987654321 e 5511987654321 contam como o mesmo número.)
-- Se já houver dois cadastros com o mesmo celular, aparece um aviso e o resto do arquivo roda normalmente;
-- corrija um dos cadastros e rode o arquivo de novo.
do $$
begin
  create unique index if not exists profiles_phone_key
    on public.profiles ((regexp_replace(phone, '^55([0-9]{10,11})$', '\1')));
exception when unique_violation then
  raise notice 'Há celulares repetidos em profiles. Corrija e rode este arquivo de novo.';
end $$;

-- Caronas oferecidas pelos motoristas
create table if not exists public.rides (
  id           uuid primary key default gen_random_uuid(),
  driver_id    uuid not null default auth.uid() references public.profiles on delete cascade,
  ride_date    date not null,
  ride_time    time not null,
  origin       text not null check (char_length(origin) between 2 and 120),
  destination  text not null check (char_length(destination) between 2 and 120),
  seats        int  not null check (seats between 1 and 8),
  note         text check (char_length(note) <= 300),
  delay_min    int  check (delay_min between 1 and 120),       -- atraso avisado pelo motorista
  canceled     boolean not null default false,
  created_at   timestamptz not null default now()
);
create index if not exists rides_date_idx on public.rides (ride_date, ride_time);

-- Vagas reservadas (passageiro x carona)
create table if not exists public.bookings (
  id            uuid primary key default gen_random_uuid(),
  ride_id       uuid not null references public.rides on delete cascade,
  passenger_id  uuid not null references public.profiles on delete cascade,
  confirmed_at  timestamptz,                                   -- confirmou que vai mesmo
  created_at    timestamptz not null default now(),
  unique (ride_id, passenger_id)
);

-- Pedidos de carona para a coordenação encaixar
create table if not exists public.requests (
  id           uuid primary key default gen_random_uuid(),
  person_id    uuid not null default auth.uid() references public.profiles on delete cascade,
  req_date     date not null,
  req_time     time not null,
  origin       text not null check (char_length(origin) between 2 and 120),
  destination  text not null check (char_length(destination) between 2 and 120),
  note         text check (char_length(note) <= 300),
  status       text not null default 'aberto' check (status in ('aberto', 'atendido', 'cancelado')),
  ride_id      uuid references public.rides on delete set null,
  created_at   timestamptz not null default now()
);
create index if not exists requests_date_idx on public.requests (req_date);

-- ---------- Funções auxiliares ----------

-- A pessoa logada é da coordenação?
create or replace function public.is_coord()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select is_coord from public.profiles where id = auth.uid()), false)
$$;

-- A pessoa logada foi aprovada (ou é da coordenação)?
create or replace function public.is_member()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select approved or is_coord from public.profiles where id = auth.uid()), false)
$$;

-- Só a coordenação pode dar ou tirar o papel de coordenação e aprovar cadastros
-- (pelo SQL Editor do Supabase também pode, porque lá você é o administrador)
create or replace function public.guard_profile()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_coord() then
    if new.is_coord is distinct from old.is_coord then
      raise exception 'Só a coordenação pode mudar quem é da coordenação';
    end if;
    if new.approved is distinct from old.approved then
      raise exception 'Só a coordenação pode aprovar cadastros';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_profile on public.profiles;
create trigger guard_profile before update on public.profiles
  for each row execute function public.guard_profile();

-- Não deixa reservar carona lotada, cancelada ou a própria
create or replace function public.check_seat()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  r public.rides;
  taken int;
begin
  select * into r from public.rides where id = new.ride_id for update;
  if r.id is null or r.canceled then
    raise exception 'Esta carona foi cancelada';
  end if;
  if r.driver_id = new.passenger_id then
    raise exception 'O motorista não pode reservar vaga na própria carona';
  end if;
  select count(*) into taken from public.bookings where ride_id = new.ride_id;
  if taken >= r.seats then
    raise exception 'Esta carona já está lotada';
  end if;
  return new;
end $$;
drop trigger if exists check_seat on public.bookings;
create trigger check_seat before insert on public.bookings
  for each row execute function public.check_seat();

-- Uma reserva não pode mudar de carona nem de passageiro (só confirmar presença).
-- Para trocar de carona, cancela-se a reserva e faz-se outra, passando pela checagem de vagas.
create or replace function public.guard_booking()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.ride_id is distinct from old.ride_id or new.passenger_id is distinct from old.passenger_id then
    raise exception 'Uma reserva não pode mudar de carona nem de passageiro';
  end if;
  return new;
end $$;
drop trigger if exists guard_booking on public.bookings;
create trigger guard_booking before update on public.bookings
  for each row execute function public.guard_booking();

-- O motorista não pode diminuir as vagas para menos do que já foi reservado
-- nem passar a carona para outra pessoa
create or replace function public.guard_ride()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  taken int;
begin
  if new.driver_id is distinct from old.driver_id then
    raise exception 'A carona não pode mudar de motorista';
  end if;
  if new.seats < old.seats then
    select count(*) into taken from public.bookings where ride_id = new.id;
    if new.seats < taken then
      raise exception 'Já há % vagas reservadas nesta carona', taken;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_ride on public.rides;
create trigger guard_ride before update on public.rides
  for each row execute function public.guard_ride();

-- Apagar a própria conta (direito previsto na LGPD).
-- Remove o login; perfil, caronas oferecidas, reservas e pedidos são apagados junto.
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'Não autenticado';
  end if;
  delete from auth.users where id = auth.uid();
end $$;

-- ---------- Permissões básicas ----------
-- Projetos novos do Supabase não liberam as tabelas automaticamente para o app.
-- Isto libera o acesso; quem pode ver e mudar cada linha é decidido pelas regras abaixo.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.profiles, public.rides, public.bookings, public.requests to authenticated;
grant execute on function public.is_coord() to authenticated;
grant execute on function public.is_member() to authenticated;
grant execute on function public.delete_my_account() to authenticated;
revoke execute on function public.delete_my_account() from anon, public;

-- Telefone e bairro são dados pessoais: ninguém lê essas colunas direto da tabela.
-- Cada pessoa vê os próprios; a coordenação vê de todos; e quem está na mesma carona
-- (motorista e passageiros) vê o do outro, para combinar pelo WhatsApp.
revoke select on public.profiles from authenticated;
grant select (id, name, is_coord, approved, consent_at, created_at) on public.profiles to authenticated;

create or replace function public.contacts()
returns table (id uuid, phone text, bairro text)
language sql stable security definer set search_path = public as $$
  select p.id, p.phone, p.bairro
  from public.profiles p
  where p.id = auth.uid()
     or public.is_coord()
     or (public.is_member() and exists (
          select 1 from public.rides r join public.bookings b on b.ride_id = r.id
          where not r.canceled and r.ride_date >= current_date - 1
            and ((r.driver_id = auth.uid() and b.passenger_id = p.id)
              or (b.passenger_id = auth.uid() and r.driver_id = p.id))))
$$;
revoke execute on function public.contacts() from anon, public;
grant execute on function public.contacts() to authenticated;

-- O servidor do app (api/entrar.js, com a chave secreta) precisa achar a conta pelo celular.
-- Projetos novos do Supabase não liberam as tabelas nem para a chave secreta, então liberamos só isto.
grant usage on schema public to service_role;
grant select (id, phone) on public.profiles to service_role;

-- ---------- Regras de acesso (Row Level Security) ----------

alter table public.profiles enable row level security;
alter table public.rides    enable row level security;
alter table public.bookings enable row level security;
alter table public.requests enable row level security;

-- Perfis: cada um vê o seu; membros aprovados veem o nome dos outros aprovados;
-- a coordenação vê todos, inclusive quem aguarda aprovação.
-- (Telefone e bairro só pela função contacts(), mais acima.)
drop policy if exists "perfis: ver"      on public.profiles;
drop policy if exists "perfis: criar"    on public.profiles;
drop policy if exists "perfis: editar"   on public.profiles;
create policy "perfis: ver"    on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_coord() or (approved and public.is_member()));
create policy "perfis: criar"  on public.profiles for insert to authenticated
  with check (id = auth.uid() and is_coord = false and approved = false);
create policy "perfis: editar" on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_coord());

-- Caronas: membros aprovados veem; o motorista (ou a coordenação) edita
drop policy if exists "caronas: ver"     on public.rides;
drop policy if exists "caronas: criar"   on public.rides;
drop policy if exists "caronas: editar"  on public.rides;
drop policy if exists "caronas: apagar"  on public.rides;
create policy "caronas: ver"    on public.rides for select to authenticated using (public.is_member());
create policy "caronas: criar"  on public.rides for insert to authenticated
  with check (driver_id = auth.uid() and public.is_member());
create policy "caronas: editar" on public.rides for update to authenticated
  using ((driver_id = auth.uid() and public.is_member()) or public.is_coord());
create policy "caronas: apagar" on public.rides for delete to authenticated
  using (driver_id = auth.uid() or public.is_coord());

-- Reservas: membros aprovados veem; o passageiro reserva/confirma/cancela a sua;
-- a coordenação pode encaixar alguém; o motorista pode tirar alguém da carona dele
drop policy if exists "reservas: ver"      on public.bookings;
drop policy if exists "reservas: criar"    on public.bookings;
drop policy if exists "reservas: editar"   on public.bookings;
drop policy if exists "reservas: apagar"   on public.bookings;
create policy "reservas: ver"    on public.bookings for select to authenticated using (public.is_member());
create policy "reservas: criar"  on public.bookings for insert to authenticated
  with check ((passenger_id = auth.uid() and public.is_member()) or public.is_coord());
create policy "reservas: editar" on public.bookings for update to authenticated
  using (passenger_id = auth.uid() or public.is_coord());
create policy "reservas: apagar" on public.bookings for delete to authenticated
  using (
    passenger_id = auth.uid() or public.is_coord()
    or exists (select 1 from public.rides r where r.id = ride_id and r.driver_id = auth.uid())
  );

-- Pedidos: cada pessoa vê os seus; a coordenação vê e atende todos
drop policy if exists "pedidos: ver"     on public.requests;
drop policy if exists "pedidos: criar"   on public.requests;
drop policy if exists "pedidos: editar"  on public.requests;
create policy "pedidos: ver"    on public.requests for select to authenticated
  using (person_id = auth.uid() or public.is_coord());
create policy "pedidos: criar"  on public.requests for insert to authenticated
  with check (person_id = auth.uid() and public.is_member());
create policy "pedidos: editar" on public.requests for update to authenticated
  using (person_id = auth.uid() or public.is_coord());

-- ---------- Atualização ao vivo ----------
-- Faz o app atualizar sozinho quando alguém reserva, confirma ou avisa atraso.
do $$
begin
  begin alter publication supabase_realtime add table public.rides;    exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.bookings; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.requests; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.profiles; exception when duplicate_object then null; end;
end $$;

-- ---------- Primeira pessoa da coordenação ----------
-- Depois de criar sua conta no app, rode a linha abaixo trocando o e-mail:
-- update public.profiles set is_coord = true, approved = true
--   where id = (select id from auth.users where email = 'seu-email@exemplo.com');
