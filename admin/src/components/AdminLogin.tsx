import { useState, useEffect } from 'react';
import { Lock, Mail, KeyRound, ArrowLeft, CheckCircle2, AlertCircle } from 'lucide-react';
import { deriveBrandInitials } from '../../../src/utils/siteTokens';

interface AdminLoginProps {
  onSuccess: (admin: { id: number; email: string }) => void;
}

export default function AdminLogin({ onSuccess }: AdminLoginProps) {
  const params = new URLSearchParams(window.location.search);
  const initialResetToken = params.get('resetToken') || '';

  const [mode, setMode] = useState<'login' | 'forgot' | 'reset'>(
    initialResetToken ? 'reset' : 'login'
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetToken, setResetToken] = useState(initialResetToken);
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [practiceName, setPracticeName] = useState('');

  useEffect(() => {
    fetch('/api/public/config')
      .then(r => (r.ok ? r.json() : null))
      .then(cfg => {
        if (cfg?.practiceName) setPracticeName(cfg.practiceName);
      })
      .catch(() => {});
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await fetch('/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Sign in failed.');
      }
      onSuccess(data.admin || { id: 1, email: email.trim() });
    } catch (err: any) {
      setError(err.message || 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await fetch('/auth/forgot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Request failed.');
      }
      setInfo(data.message || 'If an account exists, a reset link has been sent.');
    } catch (err: any) {
      setError(err.message || 'Unable to send reset link.');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await fetch('/auth/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: resetToken.trim(), newPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Password reset failed.');
      }
      window.history.replaceState({}, '', window.location.pathname);
      setMode('login');
      setPassword('');
      setInfo('Password updated. Please sign in with your new password.');
    } catch (err: any) {
      setError(err.message || 'Unable to reset password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'var(--bg)',
      padding: '24px',
      color: 'var(--ink)',
    }}>
      <div style={{
        width: '100%',
        maxWidth: '420px',
        background: 'var(--card)',
        border: '1px solid var(--line)',
        borderRadius: '16px',
        padding: '32px',
        boxShadow: '0 16px 40px rgba(0, 0, 0, 0.08)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '24px' }}>
          <div style={{
            width: '42px',
            height: '42px',
            borderRadius: '12px',
            background: 'var(--acc)',
            color: 'var(--on-acc)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 700,
            fontSize: '15px',
          }}>
            {deriveBrandInitials(practiceName || 'Admin')}
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: '20px', fontWeight: 700 }}>{practiceName || 'Practice Admin'}</h1>
            <p style={{ margin: '2px 0 0', fontSize: '13px', color: 'var(--mut)' }}>
              {mode === 'login' && 'Sign in to manage appointments'}
              {mode === 'forgot' && 'Request a password reset link'}
              {mode === 'reset' && 'Set a new admin password'}
            </p>
          </div>
        </div>

        {error && (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '10px 12px',
            borderRadius: '8px',
            background: 'var(--danger-bg)',
            color: 'var(--danger)',
            fontSize: '13px',
            marginBottom: '16px',
          }}>
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {info && (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '10px 12px',
            borderRadius: '8px',
            background: 'var(--success-bg)',
            color: 'var(--success)',
            fontSize: '13px',
            marginBottom: '16px',
          }}>
            <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
            <span>{info}</span>
          </div>
        )}

        {mode === 'login' && (
          <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }} htmlFor="login-email">
                Email
              </label>
              <div style={{ position: 'relative' }}>
                <Mail className="w-4 h-4" style={{ position: 'absolute', left: '12px', top: '12px', color: 'var(--mut)' }} />
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="admin@example.com"
                  className="admin-input"
                  style={{ width: '100%', paddingLeft: '36px' }}
                />
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }} htmlFor="login-password">
                Password
              </label>
              <div style={{ position: 'relative' }}>
                <Lock className="w-4 h-4" style={{ position: 'absolute', left: '12px', top: '12px', color: 'var(--mut)' }} />
                <input
                  id="login-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="admin-input"
                  style={{ width: '100%', paddingLeft: '36px' }}
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              style={{
                marginTop: '6px',
                padding: '11px 16px',
                borderRadius: '10px',
                border: 'none',
                background: 'var(--acc)',
                color: 'var(--on-acc)',
                fontWeight: 600,
                fontSize: '14px',
                cursor: loading ? 'wait' : 'pointer',
                opacity: loading ? 0.7 : 1,
              }}
            >
              {loading ? 'Signing in...' : 'Sign In'}
            </button>

            <button
              type="button"
              onClick={() => { setMode('forgot'); setError(null); setInfo(null); }}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--mut)',
                fontSize: '13px',
                cursor: 'pointer',
                textAlign: 'center',
                padding: '4px',
              }}
            >
              Forgot password?
            </button>
          </form>
        )}

        {mode === 'forgot' && (
          <form onSubmit={handleForgot} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }} htmlFor="f-adminlogin-admin-email">
                Admin Email
              </label>
              <input id="f-adminlogin-admin-email"
                type="email"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="admin@example.com"
                className="admin-input"
                style={{ width: '100%' }}
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              style={{
                padding: '11px 16px',
                borderRadius: '10px',
                border: 'none',
                background: 'var(--acc)',
                color: 'var(--on-acc)',
                fontWeight: 600,
                fontSize: '14px',
                cursor: loading ? 'wait' : 'pointer',
              }}
            >
              {loading ? 'Sending...' : 'Send Reset Link'}
            </button>

            <button
              type="button"
              onClick={() => { setMode('login'); setError(null); }}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--mut)',
                fontSize: '13px',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '4px',
              }}
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Sign In
            </button>
          </form>
        )}

        {mode === 'reset' && (
          <form onSubmit={handleReset} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }} htmlFor="f-adminlogin-reset-token">
                Reset Token
              </label>
              <input id="f-adminlogin-reset-token"
                type="text"
                required
                value={resetToken}
                onChange={e => setResetToken(e.target.value)}
                placeholder="Paste reset token"
                className="admin-input"
                style={{ width: '100%', fontFamily: 'monospace' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }} htmlFor="new-password">
                New Password (min 8 chars)
              </label>
              <div style={{ position: 'relative' }}>
                <KeyRound className="w-4 h-4" style={{ position: 'absolute', left: '12px', top: '12px', color: 'var(--mut)' }} />
                <input
                  id="new-password"
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  placeholder="Enter new password"
                  className="admin-input"
                  style={{ width: '100%', paddingLeft: '36px' }}
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              style={{
                padding: '11px 16px',
                borderRadius: '10px',
                border: 'none',
                background: 'var(--acc)',
                color: 'var(--on-acc)',
                fontWeight: 600,
                fontSize: '14px',
                cursor: loading ? 'wait' : 'pointer',
              }}
            >
              {loading ? 'Updating...' : 'Update Password'}
            </button>

            <button
              type="button"
              onClick={() => { setMode('login'); setError(null); }}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--mut)',
                fontSize: '13px',
                cursor: 'pointer',
              }}
            >
              Back to Sign In
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
