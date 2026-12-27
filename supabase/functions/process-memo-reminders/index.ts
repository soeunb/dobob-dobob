import { createClient } from 'npm:@supabase/supabase-js@2';
import webPush from 'npm:web-push@3.6.7';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

/** 앱을 지웠거나 알림을 끈 기기는 404, 410으로 답한다. */
function isExpiredSubscription(result: PromiseSettledResult<unknown>) {
  if (result.status !== 'rejected') return false;
  const statusCode = (result.reason as { statusCode?: number })?.statusCode;
  return statusCode === 404 || statusCode === 410;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  const cronSecret = Deno.env.get('CRON_SECRET');
  if (!cronSecret || req.headers.get('x-cron-secret') !== cronSecret) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const vapidSubject = Deno.env.get('VAPID_SUBJECT') || 'mailto:hello@example.com';
    const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY');
    const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY');

    if (!supabaseUrl || !serviceRoleKey || !vapidPublicKey || !vapidPrivateKey) {
      return jsonResponse({ error: 'Missing Supabase or VAPID environment variables.' }, 500);
    }

    const admin = createClient(supabaseUrl, serviceRoleKey);
    const { data: reminders, error: reminderError } = await admin
      .from('memo_reminders')
      .select('id,memo_id,household_id,sender_id,target_user_ids,remind_at')
      .eq('status', 'pending')
      .lte('remind_at', new Date().toISOString())
      .limit(25);

    if (reminderError) throw reminderError;

    webPush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

    let sent = 0;
    let skipped = 0;
    let failed = 0;

    for (const reminder of reminders || []) {
      // 보내기 전에 먼저 처리한 것으로 표시해서, 실행이 겹쳐도 같은 알림을 두 번 보내지 않는다.
      const { data: claimed, error: claimError } = await admin
        .from('memo_reminders')
        .update({ status: 'sent', sent_at: new Date().toISOString() })
        .eq('id', reminder.id)
        .eq('status', 'pending')
        .select('id')
        .maybeSingle();

      if (claimError) throw claimError;
      if (!claimed) continue;

      const { data: memo } = await admin
        .from('fridge_memos')
        .select('id,text')
        .eq('id', reminder.memo_id)
        .maybeSingle();

      if (!memo) {
        skipped += 1;
        await admin.from('memo_reminders').update({ status: 'skipped', sent_at: null }).eq('id', reminder.id);
        continue;
      }

      const { data: sender } = await admin
        .from('profiles')
        .select('display_name')
        .eq('id', reminder.sender_id)
        .maybeSingle();

      const { data: members, error: memberError } = await admin
        .from('household_members')
        .select('user_id')
        .eq('household_id', reminder.household_id);

      if (memberError) throw memberError;

      const allowedTargets = new Set((members || []).map((member) => member.user_id));
      const targetIds = ((reminder.target_user_ids?.length ? reminder.target_user_ids : [...allowedTargets]) as string[])
        .filter((userId) => userId !== reminder.sender_id && allowedTargets.has(userId));

      const { data: subscriptions, error: subscriptionError } = targetIds.length > 0
        ? await admin.from('push_subscriptions').select('id,endpoint,p256dh,auth').in('user_id', targetIds)
        : { data: [], error: null };

      if (subscriptionError) throw subscriptionError;

      const message = JSON.stringify({
        kind: 'memo_reminder',
        title: sender?.display_name
          ? `${sender.display_name}님이 남긴 메모를 확인해보세요`
          : '우리집 메모를 확인해보세요',
        body: memo.text,
        url: '/',
        source_id: memo.id,
      });

      const results = await Promise.allSettled((subscriptions || []).map((subscription) =>
        webPush.sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: {
              p256dh: subscription.p256dh,
              auth: subscription.auth,
            },
          },
          message,
        ),
      ));

      const sentCount = results.filter((result) => result.status === 'fulfilled').length;
      sent += sentCount;
      failed += results.length - sentCount;

      results.forEach((result) => {
        if (result.status === 'rejected') {
          console.error('[process-memo-reminders] push failed', (result.reason as { statusCode?: number })?.statusCode, String(result.reason));
        }
      });

      const expiredIds = (subscriptions || [])
        .filter((_, index) => isExpiredSubscription(results[index]))
        .map((subscription) => subscription.id);
      if (expiredIds.length > 0) {
        await admin.from('push_subscriptions').delete().in('id', expiredIds);
      }

      if (sentCount === 0) {
        await admin
          .from('memo_reminders')
          .update({ status: results.length === 0 ? 'skipped' : 'failed', sent_at: null })
          .eq('id', reminder.id);
        if (results.length === 0) skipped += 1;
      }
    }

    return jsonResponse({ processed: reminders?.length || 0, sent, skipped, failed });
  } catch (error) {
    console.error('[process-memo-reminders] failed', error);
    return jsonResponse({ error: error instanceof Error ? error.message : 'Unknown error' }, 500);
  }
});
