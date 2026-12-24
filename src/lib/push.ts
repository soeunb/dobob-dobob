import { supabase } from './supabase';

const vapidPublicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY;

type PushStatus =
  | 'unsupported'
  | 'missing-key'
  | 'default'
  | 'denied'
  | 'granted';

export type PushNotifyKind = 'mission_created' | 'memo_created' | 'memo_reminder' | 'test';

export function getPushStatus(): PushStatus {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return 'unsupported';
  }

  if (!vapidPublicKey) return 'missing-key';
  return Notification.permission;
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  return Uint8Array.from([...rawData].map((char) => char.charCodeAt(0)));
}

/** 아이폰은 홈 화면에 추가한 앱에서만 알림을 켤 수 있다. */
export function needsHomeScreenForPush() {
  const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent);
  return isIos && !window.matchMedia('(display-mode: standalone)').matches;
}

export async function registerPushSubscription() {
  const status = getPushStatus();
  if (status === 'unsupported') {
    throw new Error(needsHomeScreenForPush()
      ? '홈 화면에 추가한 도밥도밥에서 켜주세요.'
      : '이 브라우저는 푸시 알림을 지원하지 않아요.');
  }
  if (status === 'missing-key') throw new Error('알림 설정이 아직 끝나지 않았어요.');

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('알림 권한이 꺼져 있어요. 폰 설정에서 도밥도밥 알림을 켜주세요.');
  }
  await syncPushSubscription();
}

/** 알림을 허용한 기기의 구독을 새로 확인하고 저장한다. 앱을 켤 때마다 불러도 된다. */
export async function syncPushSubscription() {
  if (getPushStatus() !== 'granted') return;
  await navigator.serviceWorker.register('/sw.js');
  const registration = await navigator.serviceWorker.ready;

  let subscription = await registration.pushManager.getSubscription();
  if (subscription && !usesCurrentKey(subscription)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await subscribe(registration);

  try {
    await saveSubscription(subscription);
  } catch {
    // 이 기기에서 다른 계정이 쓰던 구독이면 저장이 막히므로 새로 만든다.
    await subscription.unsubscribe();
    await saveSubscription(await subscribe(registration));
  }
}

/** 로그아웃한 기기로 가족의 메모 알림이 가지 않게 한다. */
export async function removePushSubscription() {
  if (!supabase || getPushStatus() !== 'granted') return;
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return;
  await supabase.from('push_subscriptions').delete().eq('endpoint', subscription.endpoint);
  await subscription.unsubscribe();
}

function subscribe(registration: ServiceWorkerRegistration) {
  return registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
  });
}

function usesCurrentKey(subscription: PushSubscription) {
  const key = subscription.options.applicationServerKey;
  if (!key) return true;
  const current = urlBase64ToUint8Array(vapidPublicKey);
  const saved = new Uint8Array(key);
  return saved.length === current.length && saved.every((byte, index) => byte === current[index]);
}

async function saveSubscription(subscription: PushSubscription) {
  if (!supabase) throw new Error('Supabase 연결을 확인해주세요.');
  const { endpoint, keys } = subscription.toJSON();
  if (!endpoint || !keys?.p256dh || !keys.auth) {
    throw new Error('푸시 구독 정보를 만들지 못했어요.');
  }

  const { error } = await supabase
    .from('push_subscriptions')
    .upsert(
      {
        endpoint,
        p256dh: keys.p256dh,
        auth: keys.auth,
        user_agent: navigator.userAgent,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'endpoint' },
    );
  if (error) throw error;
}

/** 내 폰으로 테스트 알림을 보내고, 받은 기기 수를 돌려준다. */
export async function sendTestPush(householdId: string): Promise<number> {
  if (!supabase) throw new Error('Supabase 연결을 확인해주세요.');
  const { data, error } = await supabase.functions.invoke('send-push', {
    body: {
      kind: 'test' satisfies PushNotifyKind,
      household_id: householdId,
      title: '도밥도밥 알림 테스트',
      body: '이렇게 메모 알림이 와요!',
      url: '/',
    },
  });
  if (error) throw error;
  return data?.sent ?? 0;
}

export async function notifyHouseholdPush(input: {
  kind: PushNotifyKind;
  householdId: string;
  title: string;
  body: string;
  url?: string;
  sourceId?: string;
}) {
  if (!supabase) return;
  const { error } = await supabase.functions.invoke('send-push', {
    body: {
      kind: input.kind,
      household_id: input.householdId,
      title: input.title,
      body: input.body,
      url: input.url || '/',
      source_id: input.sourceId,
    },
  });

  if (error) throw error;
}
