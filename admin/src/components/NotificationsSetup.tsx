import { useEffect, useState } from 'react';
import { Bell, BellOff, Smartphone } from 'lucide-react';

type Status =
  | 'checking'
  | 'unsupported'
  | 'ios-not-installed'
  | 'denied'
  | 'off'
  | 'on'
  | 'working';

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function isIos(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isStandalone(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;
}

/**
 * Walks her through turning on push (4-hour prompts and morning summary).
 * iOS only delivers web push to a Home Screen app, and only after a tap-triggered request.
 */
export default function NotificationsSetup() {
  const [status, setStatus] = useState<Status>('checking');
  const [message, setMessage] = useState('');

  useEffect(() => {
    (async () => {
      if (isIos() && !isStandalone()) return setStatus('ios-not-installed');
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
        return setStatus('unsupported');
      }
      if (Notification.permission === 'denied') return setStatus('denied');
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      setStatus(sub ? 'on' : 'off');
    })().catch(() => setStatus('unsupported'));
  }, []);

  const enable = async () => {
    setStatus('working');
    setMessage('');
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setStatus(permission === 'denied' ? 'denied' : 'off');
        return;
      }
      const keyRes = await fetch('/api/admin/push/public-key');
      if (!keyRes.ok) throw new Error('The server is not set up for notifications.');
      const { publicKey } = await keyRes.json();

      const reg = await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ||
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
        }));

      const saveRes = await fetch('/api/admin/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sub.toJSON()),
      });
      if (!saveRes.ok) throw new Error('Could not save this device.');

      const testRes = await fetch('/api/admin/push/test', { method: 'POST' });
      const test = testRes.ok ? await testRes.json() : { delivered: 0 };
      setStatus('on');
      setMessage(test.delivered > 0 ? 'A test notification was sent to this device.' : 'Saved. The test notification could not be delivered yet.');
    } catch (err: any) {
      setStatus('off');
      setMessage(err?.message || 'Could not turn on notifications.');
    }
  };

  const disable = async () => {
    setStatus('working');
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await fetch('/api/admin/push/unsubscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        }).catch(() => {});
        await sub.unsubscribe();
      }
      setStatus('off');
      setMessage('Notifications are off on this device.');
    } catch {
      setStatus('on');
    }
  };

  const box: React.CSSProperties = {
    border: '1px solid var(--line)',
    borderRadius: 12,
    padding: 16,
    background: 'var(--card, var(--off))',
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
  };
  const btn: React.CSSProperties = {
    alignSelf: 'flex-start',
    padding: '10px 16px',
    minHeight: 44,
    borderRadius: 8,
    border: '1px solid var(--line)',
    background: 'var(--ink)',
    color: 'var(--bg)',
    fontWeight: 600,
    cursor: 'pointer',
  };

  return (
    <section style={box} aria-labelledby="notif-setup-title">
      <h3 id="notif-setup-title" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8, fontSize: 16 }}>
        <Bell size={18} /> Appointment notifications
      </h3>
      <p style={{ margin: 0, color: 'var(--mut)', fontSize: 14 }}>
        Get a prompt 4 hours before each appointment and a summary at 7:00 each morning. The same prompts always appear on the Today screen.
      </p>

      {status === 'checking' && <p style={{ margin: 0 }}>Checking this device…</p>}

      {status === 'ios-not-installed' && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 14 }}>
          <Smartphone size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <ol style={{ margin: 0, paddingLeft: 18 }}>
            <li>In Safari, tap the Share button.</li>
            <li>Choose <strong>Add to Home Screen</strong>.</li>
            <li>Open the app from your Home Screen and come back to this page.</li>
          </ol>
        </div>
      )}

      {status === 'unsupported' && (
        <p style={{ margin: 0, fontSize: 14 }}>This browser cannot receive notifications. Use the Today screen for reminders.</p>
      )}

      {status === 'denied' && (
        <p style={{ margin: 0, fontSize: 14, display: 'flex', gap: 8 }}>
          <BellOff size={18} /> Notifications are blocked. On iPhone: Settings → Notifications → this app → Allow Notifications.
        </p>
      )}

      {(status === 'off' || status === 'working') && (
        <button type="button" style={btn} onClick={enable} disabled={status === 'working'}>
          {status === 'working' ? 'Turning on…' : 'Turn on notifications'}
        </button>
      )}

      {status === 'on' && (
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 14, fontWeight: 600 }}>On for this device</span>
          <button type="button" style={{ ...btn, background: 'transparent', color: 'var(--ink)' }} onClick={disable}>
            Turn off
          </button>
        </div>
      )}

      {message && <p role="status" style={{ margin: 0, fontSize: 13, color: 'var(--mut)' }}>{message}</p>}
    </section>
  );
}
