-- 메뉴 그림을 직접 고른 기록. 가족방 + 메뉴명마다 한 줄.
-- 새 테이블만 추가하고 기존 테이블과 기록은 바꾸지 않는다.

begin;

create table public.menu_icons (
  household_id uuid not null references public.households(id) on delete cascade,
  menu_name text not null check (menu_name <> ''),
  icon text not null check (icon ~ '^[a-z-]{1,40}$'),
  updated_at timestamptz not null default now(),
  primary key (household_id, menu_name)
);

create trigger menu_icons_touch_updated_at
before update on public.menu_icons
for each row execute function public.touch_updated_at();

alter table public.menu_icons enable row level security;

create policy "members can manage menu icons"
on public.menu_icons
for all
to authenticated
using (public.is_household_member(household_id))
with check (public.is_household_member(household_id));

revoke all on public.menu_icons from anon;
grant select, insert, update, delete on public.menu_icons to authenticated;

commit;

notify pgrst, 'reload schema';
