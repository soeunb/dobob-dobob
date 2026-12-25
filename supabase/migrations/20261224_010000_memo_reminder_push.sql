-- 메모 알림을 정해진 시간에 보내기 위한 설정.
-- 함수 하나와 1분마다 도는 예약 작업만 추가하고, 기존 테이블과 기록은 바꾸지 않는다.
-- 먼저 vault에 dobab_functions_url, dobab_cron_secret이 있어야 한다. (scripts/setup-push.mjs가 만들어준다)

create extension if not exists pg_cron;
create extension if not exists pg_net;

begin;

-- 가족 중 누가 알림을 켰는지만 알려준다. 기기 주소 같은 구독 정보는 내보내지 않는다.
create or replace function public.household_push_ready(target_household_id uuid)
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select distinct members.user_id
  from public.household_members members
  join public.push_subscriptions subscriptions on subscriptions.user_id = members.user_id
  where members.household_id = target_household_id
    and public.is_household_member(target_household_id)
$$;

revoke all on function public.household_push_ready(uuid) from public, anon;
grant execute on function public.household_push_ready(uuid) to authenticated;

commit;

-- 같은 이름으로 다시 실행하면 기존 예약을 덮어쓴다. 보낼 알림이 없는 시간에는 아무것도 호출하지 않는다.
select cron.schedule(
  'dobab-process-memo-reminders',
  '* * * * *',
  $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'dobab_functions_url')
      || '/process-memo-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'dobab_cron_secret')
    ),
    body := '{}'::jsonb
  )
  where exists (
    select 1 from public.memo_reminders where status = 'pending' and remind_at <= now()
  );
  $job$
);

notify pgrst, 'reload schema';
