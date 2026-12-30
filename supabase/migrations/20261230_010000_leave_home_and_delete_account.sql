-- 우리집 나가기와 회원 탈퇴.
-- 함수 두 개를 추가하고 작성자 보호 함수 하나를 고친다. 이 SQL을 실행하는 것만으로 기존 기록은 바뀌지 않는다.

begin;

-- 작성자는 아무도 바꿀 수 없다. 탈퇴로 작성자가 사라질 때만 비울 수 있다.
create or replace function public.enforce_author_id_integrity()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is null then
      raise exception 'Authentication is required to create authored content.'
        using errcode = '42501';
    end if;

    new.author_id := auth.uid();
  elsif tg_op = 'UPDATE' then
    if new.author_id is null
      and pg_trigger_depth() > 1
      and not exists (select 1 from public.profiles where id = old.author_id)
    then
      return new;
    end if;

    new.author_id := old.author_id;
  end if;

  return new;
end;
$$;

-- 우리집에서 나간다. 남은 사람이 있으면 기록은 그대로 둔다.
-- 마지막 사람이면 우리집과 모든 기록을 지운다. 화면에서 확인한 경우(delete_if_last)에만 지운다.
create or replace function public.leave_household(target_household_id uuid, delete_if_last boolean default false)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  me uuid := auth.uid();
  next_owner uuid;
begin
  if me is null then
    raise exception 'Login is required.' using errcode = '42501';
  end if;

  -- 두 사람이 동시에 나가도 순서대로 처리한다.
  perform 1 from public.households where id = target_household_id for update;

  if not exists (
    select 1 from public.household_members
    where household_id = target_household_id and user_id = me
  ) then
    raise exception 'Not a member of this household.' using errcode = '42501';
  end if;

  select user_id into next_owner
  from public.household_members
  where household_id = target_household_id and user_id <> me
  order by created_at, id
  limit 1;

  if next_owner is null then
    if not delete_if_last then
      raise exception 'LAST_MEMBER';
    end if;
    delete from public.households where id = target_household_id;
    return;
  end if;

  delete from public.memo_reminders
  where household_id = target_household_id and sender_id = me and status = 'pending';

  delete from public.household_members
  where household_id = target_household_id and user_id = me;

  -- 만든 사람이 나가면 가장 먼저 들어온 사람이 이어받는다.
  if exists (select 1 from public.households where id = target_household_id and created_by = me) then
    update public.households set created_by = next_owner where id = target_household_id;
    update public.household_members set role = 'owner'
    where household_id = target_household_id and user_id = next_owner;
  end if;
end;
$$;

-- 내 계정만 지운다. 이름, 이메일, 알림 받는 기기도 함께 지워진다.
create or replace function public.delete_my_account(delete_if_last boolean default false)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  me uuid := auth.uid();
  home record;
begin
  if me is null then
    raise exception 'Login is required.' using errcode = '42501';
  end if;

  for home in select household_id from public.household_members where user_id = me loop
    perform public.leave_household(home.household_id, delete_if_last);
  end loop;

  delete from auth.users where id = me;
end;
$$;

revoke all on function public.leave_household(uuid, boolean) from public, anon;
revoke all on function public.delete_my_account(boolean) from public, anon;
grant execute on function public.leave_household(uuid, boolean) to authenticated;
grant execute on function public.delete_my_account(boolean) to authenticated;

commit;

notify pgrst, 'reload schema';
