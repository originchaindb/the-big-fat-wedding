// Messages on this phone or browser: asking for permission, turning on and off, and opening the right page after a tap.
// Loading this file is enough: it keeps the address of this phone fresh, and asks once, after the first task is given or a reminder is set.
import { t } from './i18n.js';
import { S, api, brief, bus, emit, go, html, list, sheet, sheetOpen, spot, store, sync, toast } from './core.js';

const cap = window.Capacitor, native = !!cap?.isNativePlatform?.(), fcm = native ? cap.Plugins?.FirebaseMessaging : null;
const canWeb = !native && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const iPhoneTab = !native && !('PushManager' in window) && /iPhone|iPad/.test(navigator.userAgent) && !navigator.standalone;
let allowed = canWeb ? Notification.permission : 'default', on = false, waitFid = null;

// off: not set up or not possible here, install: an iPhone browser that needs the app on its home screen first,
// ask: can be turned on, blocked: the person said no in the phone's settings, on
export function pushState() {
  if (native ? !(S.features.apps && fcm) : !S.features.vapid) return 'off';
  if (iPhoneTab) return 'install';
  if (!native && !canWeb) return 'off';
  return allowed === 'denied' ? 'blocked' : on ? 'on' : 'ask';
}
export const setPushOn = (v) => { on = v; };   // what the server says about this phone
const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function subscribe() {
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  // An address from another account on this browser, or from other keys, must not be used again.
  const key = sub?.options?.applicationServerKey, same = key && btoa(String.fromCharCode(...new Uint8Array(key))) === btoa(String.fromCharCode(...bytes(S.features.vapid)));
  if (sub && (!same || store.get('push:for') !== S.device)) { await sub.unsubscribe(); sub = null; }
  sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(S.features.vapid) });
  await api('POST', '/push', { kind: 'web', subscription: sub.toJSON() });
  store.set('push:for', S.device); store.set('push:end', sub.endpoint);
}
async function register() {
  if (cap.getPlatform() === 'android') await fcm.createChannel({ id: 'plan', name: t('Tasks and reminders'), description: t('Tasks, ceremonies and payments of your wedding plan'), importance: 4, visibility: 0 });
  await new Promise((ok, no) => { const t_ = setTimeout(() => no(new Error('no answer')), 20000); waitFid = () => { clearTimeout(t_); ok(); }; fcm.register().catch(no); });
}
// Must be called from a tap: browsers ask for permission only then. Gives true when it is on.
export async function turnOn() {
  try {
    allowed = native ? ((await fcm.requestPermissions()).receive === 'granted' ? 'granted' : 'denied') : await Notification.requestPermission();
    if (allowed !== 'granted') { toast(allowed === 'denied' ? t('Messages are blocked. You can allow them in the settings of your phone.') : t('You can turn this on later in Reminders.')); emit('change'); return false; }
    await (native ? register() : subscribe());
    on = true; toast(t('Done. We will remind you on this phone.'));
  } catch (e) { console.warn('Push:', e.message); toast(t('That did not work just now. Please check your internet and try again.')); }
  emit('change');
  return on;
}
export async function turnOff() {
  await api('DELETE', '/push');
  on = false; store.set('push:for', null);
  if (native) await fcm.unregister().catch(() => {}); else await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription().then((s) => s?.unsubscribe());
  toast(t('This phone gets no more messages. Reminders still show here.')); emit('change');
}
// The gentle question, before the phone's own one. It comes once.
export function offerPush() {
  if (pushState() !== 'ask' || store.get('push:asked')) return;
  store.set('push:asked', '1');
  const s = sheet({ title: t('Shall we remind you?'), body: html`<div class="empty">${spot('notifications')}<p>${t('We tell you when someone gives you a task, the day before a ceremony, and when something is due. Never at night.')}</p></div>`,
    foot: html`<button class="btn ghost" type="button" data-close>${t('Not now')}</button><button class="btn" type="button" data-yes>${t('Yes, remind me')}</button>` });
  s.root.querySelector('[data-yes]').onclick = () => { const p = turnOn(); s.close(); return p; };
}

// Something was given to a person, or a reminder was set: now the question makes sense.
let seen = null;
const count = () => list('task').filter((t_) => t_.data.assignee && !t_.data.done).length + list('todo').filter((t_) => t_.data.remind && !t_.data.done).length;
bus.addEventListener('change', () => {
  if (navigator.setAppBadge && S.user) (S.unread ? navigator.setAppBadge(S.unread) : navigator.clearAppBadge()).catch(() => {});
  if (!S.wid || !S.role) return;
  const n = count(), grew = seen?.wid === S.wid && n > seen.n;
  seen = { wid: S.wid, n };
  if (!grew || pushState() !== 'ask' || store.get('push:asked')) return;
  let tries = 0;
  const later = setInterval(() => { if (++tries > 120 || !S.user) return clearInterval(later); if (!sheetOpen() && document.visibilityState === 'visible') { clearInterval(later); offerPush(); } }, 1200);   // after the form is closed
});
bus.addEventListener('signedout', () => {
  on = false; seen = null; store.set('push:asked', null); store.set('push:for', null);
  if (native) fcm?.unregister().catch(() => {}); else if (canWeb) navigator.serviceWorker.getRegistration().then((r) => r?.pushManager.getSubscription()).then((s) => s?.unsubscribe()).catch(() => {});
  navigator.clearAppBadge?.().catch(() => {});
});

const inside = (url) => { try { const u = new URL(url, location.origin); return u.pathname + u.search; } catch { return null; } };
if (canWeb) navigator.serviceWorker.addEventListener('message', (e) => {
  if (e.data?.type === 'open') { e.ports[0]?.postMessage('ok'); const to = inside(e.data.url); if (to) go(to); }
  if (e.data?.type === 'news') sync();
});
if (fcm) {
  fcm.addListener('registered', async ({ fid }) => { try { await api('POST', '/push', { kind: 'fcm', fid }); store.set('push:for', S.device); on = true; waitFid?.(); } catch (e) { console.warn('Push:', e.message); } });
  fcm.addListener('notificationActionPerformed', ({ notification }) => { const to = inside(notification?.data?.url || '/notifications'); if (to?.startsWith('/')) S.user ? go(to) : brief.set('next', to); });
  fcm.addListener('notificationReceived', () => sync());
}
// The address of this phone can change; look at it once each time the app opens.
async function refresh() {
  if (!S.user || !['on', 'ask'].includes(pushState()) || store.get('push:for') !== S.device) return;
  if (native) { allowed = (await fcm.checkPermissions()).receive; if (allowed === 'granted') await fcm.register(); return; }
  if (Notification.permission !== 'granted') return;
  const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
  if (!sub || sub.endpoint !== store.get('push:end')) await subscribe();
  on = true;
}
refresh().catch((e) => console.warn('Push:', e.message));
