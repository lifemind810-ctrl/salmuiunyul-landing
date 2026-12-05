-- 삶의운율 상담 신청 저장소
-- 누구나 신청서를 '넣을' 수는 있지만, 읽기·고치기·지우기는 관리자만 할 수 있다.

create table if not exists public.consultations (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  name         text not null check (char_length(btrim(name)) between 1 and 30),
  phone        text not null check (phone ~ '^[0-9]{9,12}$'),
  gender       text not null check (gender in ('male', 'female')),
  calendar     text not null check (calendar in ('solar', 'lunar', 'leap')),
  birth_date   date not null check (birth_date between date '1900-01-01' and current_date),
  birth_time   text not null default 'unknown'
               check (birth_time in ('unknown','ja','chuk','in','myo','jin','sa','o','mi','sin','yu','sul','hae')),
  concern      text not null default '' check (char_length(concern) <= 2000),
  agreed       boolean not null check (agreed),
  source       text check (char_length(source) <= 200),
  status       text not null default 'new' check (status in ('new', 'contacted', 'paid', 'done', 'hold')),
  memo         text not null default '' check (char_length(memo) <= 2000),
  updated_at   timestamptz not null default now()
);

create index if not exists consultations_created_idx on public.consultations (created_at desc);
create index if not exists consultations_phone_idx on public.consultations (phone, created_at desc);

-- 관리자 명단 (화면에서는 읽을 수 없고, 아래 함수로만 확인한다)
create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()));
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- 신청이 들어올 때: 이름 정리, 상태·메모는 기본값으로 고정, 같은 번호로 10분에 5건 넘게는 막기
create or replace function public.consultations_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    new.status := 'new';
    new.memo := '';
    new.created_at := now();
  end if;
  new.name := btrim(new.name);
  if (select count(*) from public.consultations c
        where c.phone = new.phone and c.created_at > now() - interval '10 minutes') >= 5 then
    raise exception '잠시 후 다시 신청해 주세요.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists consultations_before_insert on public.consultations;
create trigger consultations_before_insert
  before insert on public.consultations
  for each row execute function public.consultations_before_insert();

create or replace function public.consultations_touch()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists consultations_touch on public.consultations;
create trigger consultations_touch
  before update on public.consultations
  for each row execute function public.consultations_touch();

alter table public.consultations enable row level security;

drop policy if exists "누구나 신청" on public.consultations;
drop policy if exists "관리자 보기" on public.consultations;
drop policy if exists "관리자 수정" on public.consultations;
drop policy if exists "관리자 삭제" on public.consultations;

create policy "누구나 신청" on public.consultations
  for insert to anon, authenticated with check (agreed);
create policy "관리자 보기" on public.consultations
  for select to authenticated using ((select public.is_admin()));
create policy "관리자 수정" on public.consultations
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "관리자 삭제" on public.consultations
  for delete to authenticated using ((select public.is_admin()));

grant insert on public.consultations to anon, authenticated;
grant select, update, delete on public.consultations to authenticated;

-- 대표 이메일로 계정을 만들면 자동으로 관리자가 된다
create or replace function public.auto_admin()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if lower(new.email) = 'lifemind810@gmail.com' then
    insert into public.admins (user_id) values (new.id) on conflict do nothing;
  end if;
  return new;
end;
$$;
drop trigger if exists on_auth_user_created_admin on auth.users;
create trigger on_auth_user_created_admin after insert on auth.users
  for each row execute function public.auto_admin();
