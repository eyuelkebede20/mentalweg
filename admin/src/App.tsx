import { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Link, useLocation } from 'react-router-dom';
import CalendarPage from './pages/CalendarPage';
import TodayPage from './pages/TodayPage';
import ClientsPage from './pages/ClientsPage';
import IntakePage from './pages/IntakePage';
import MoneyPage from './pages/MoneyPage';
import SettingsPage from './pages/SettingsPage';
import ContentPage from './pages/ContentPage';
import ProfileSwitcher from './components/ProfileSwitcher';
import ThemeToggle from './components/ThemeToggle';
import VersionBadge from './components/VersionBadge';
import AdminLogin from './components/AdminLogin';
import { ThemeProvider } from './context/ThemeContext';
import { usePwaInstall } from './utils/usePwaInstall';
import { deriveBrandInitials } from '../../src/utils/siteTokens';
import { Calendar, Clock, Users, UserPlus, DollarSign, Settings as SettingsIcon, BookOpen, Download, X, LogOut } from 'lucide-react';

// Escape closes the topmost open modal. Every modal backdrop already closes on click,
// so a synthetic click on the last one keeps each modal's own close logic in charge.
function useEscapeClosesModals() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const backdrops = document.querySelectorAll<HTMLElement>('.admin-modal-backdrop');
      const top = backdrops[backdrops.length - 1];
      if (top) top.click();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
}

function Navigation({
  onLogout,
  practiceName,
  practitionerName,
}: {
  onLogout: () => void;
  practiceName: string;
  practitionerName: string;
}) {
  const location = useLocation();
  const { canInstall, promptInstall } = usePwaInstall();
  const [showIosTip, setShowIosTip] = useState(false);
  const [pendingPatientsCount, setPendingPatientsCount] = useState(0);
  const brandTitle = practiceName || 'Practice Admin';
  const brandInitials = deriveBrandInitials(brandTitle);

  useEffect(() => {
    const fetchPending = () => {
      fetch('/api/admin/patients/pending')
        .then(r => r.json())
        .then(data => {
          if (Array.isArray(data)) setPendingPatientsCount(data.length);
        })
        .catch(() => {});
    };
    fetchPending();
    const interval = setInterval(fetchPending, 20000);
    return () => clearInterval(interval);
  }, [location.pathname]);

  const navGroups = [
    {
      group: 'Schedule',
      items: [
        { path: '/', label: 'Today', icon: Clock },
        { path: '/calendar', label: 'Calendar', icon: Calendar },
        { path: '/intake', label: 'New Patient', icon: UserPlus },
      ],
    },
    {
      group: 'Care & Community',
      items: [
        { path: '/clients', label: 'Users & Patients', icon: Users, badge: pendingPatientsCount },
        { path: '/content', label: 'Resources', icon: BookOpen },
      ],
    },
    {
      group: 'Practice & Admin',
      items: [
        { path: '/money', label: 'Money', icon: DollarSign },
        { path: '/settings', label: 'Settings', icon: SettingsIcon },
      ],
    },
  ];

  // Phone tabs follow the spec's order: Today, Calendar, Clients, Money, Settings.
  const mobileNavTabs = [
    { path: '/', label: 'Today', icon: Clock, isActive: location.pathname === '/' || location.pathname === '/intake' },
    { path: '/calendar', label: 'Calendar', icon: Calendar, isActive: location.pathname === '/calendar' },
    { path: '/clients', label: 'Clients', icon: Users, badge: pendingPatientsCount, isActive: location.pathname === '/clients' },
    { path: '/money', label: 'Money', icon: DollarSign, isActive: location.pathname === '/money' },
    { path: '/settings', label: 'Settings', icon: SettingsIcon, isActive: location.pathname === '/settings' },
  ];

  return (
    <>
      {/* Desktop Sidebar */}
      <nav className="nav-sidebar" aria-label="Main">
        <div>
          <div className="sidebar-brand">
            <div className="brand-logo" aria-hidden="true">
              {brandInitials}
            </div>
            <div>
              <h2 className="brand-title">{brandTitle}</h2>
              <span className="brand-badge">Practice Admin</span>
            </div>
          </div>

          <div className="nav-links-list">
            {navGroups.map(group => (
              <div key={group.group} className="nav-group-section">
                <span className="nav-group-label">{group.group}</span>
                {group.items.map(item => {
                  const Icon = item.icon;
                  const active = location.pathname === item.path;
                  return (
                    <Link
                      key={item.path}
                      to={item.path}
                      className={`nav-item-link ${active ? 'active' : ''}`}
                      aria-current={active ? 'page' : undefined}
                      style={{ display: 'flex', alignItems: 'center' }}
                    >
                      <Icon className="w-4 h-4 mr-2.5" />
                      <span style={{ flex: 1 }}>{item.label}</span>
                      {Boolean(item.badge && item.badge > 0) && (
                        <span aria-label={`${item.badge} waiting for approval`} style={{
                          background: '#b45309',
                          color: '#fff',
                          fontSize: '11px',
                          fontWeight: 700,
                          padding: '1px 6px',
                          borderRadius: '999px',
                          lineHeight: '16px'
                        }}>
                          {item.badge}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        <div className="sidebar-footer">
          {canInstall && (
            <button
              type="button"
              className="pwa-install-btn"
              onClick={async () => {
                const res = await promptInstall();
                if (res === 'ios') {
                  setShowIosTip(true);
                  setTimeout(() => setShowIosTip(false), 8000);
                }
              }}
              title="Install Practice Admin app to your home screen or desktop"
            >
              <Download className="w-3.5 h-3.5 mr-1.5" />
              <span>Install App</span>
            </button>
          )}

          {showIosTip && (
            <div className="pwa-toast-ios" role="alert" style={{ fontSize: '11px', padding: '6px 10px', marginTop: 4 }}>
              <span>To install on iOS: tap Safari Share (⎋), then "Add to Home Screen" (⊞).</span>
              <button type="button" aria-label="Dismiss install tip" onClick={() => setShowIosTip(false)} style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer' }}>
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 4px' }}>
            <span style={{ fontSize: '11px', color: 'var(--mut)', fontWeight: 600 }}>THEME</span>
            <ThemeToggle compact />
          </div>
          <ProfileSwitcher practitionerName={practitionerName} practiceName={practiceName} />
          <button
            type="button"
            onClick={onLogout}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              padding: '8px 10px',
              borderRadius: '8px',
              border: '1px solid var(--line)',
              background: 'var(--off)',
              color: 'var(--ink)',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
          <VersionBadge mode="compact" />
        </div>
      </nav>

      {/* Mobile Phone Top Header */}
      <header className="mobile-top-header">
        <div className="mobile-brand">
          <div className="brand-logo-sm" aria-hidden="true" style={{ background: 'var(--acc)' }}>{brandInitials}</div>
          <div>
            <h2 className="mobile-brand-title">{brandTitle}</h2>
            <span className="mobile-brand-badge">Practice Admin</span>
          </div>
        </div>
        <div className="mobile-header-actions">
          <Link
            to="/content"
            className={`mobile-icon-link ${location.pathname === '/content' ? 'active' : ''}`}
            aria-label="Resources"
            aria-current={location.pathname === '/content' ? 'page' : undefined}
          >
            <BookOpen className="w-5 h-5" />
          </Link>
          <Link
            to="/intake"
            className="mobile-quick-intake-btn"
            title="Register New Patient"
          >
            <UserPlus className="w-3.5 h-3.5 mr-1" />
            <span>Patient</span>
          </Link>
          {canInstall && (
            <button
              type="button"
              className="mobile-install-btn"
              onClick={async () => {
                const res = await promptInstall();
                if (res === 'ios') {
                  setShowIosTip(true);
                  setTimeout(() => setShowIosTip(false), 8000);
                }
              }}
              title="Install Clinical App"
            >
              <Download className="w-3.5 h-3.5 mr-1" />
              <span>Install</span>
            </button>
          )}
          <ThemeToggle compact />
        </div>
      </header>

      {/* Mobile Phone Bottom Navigation Bar: Streamlined into 4 ergonomic hubs */}
      <nav className="mobile-bottom-nav" aria-label="Main">
        {mobileNavTabs.map(tab => {
          const Icon = tab.icon;
          return (
            <Link
              key={tab.path}
              to={tab.path}
              className={`mobile-nav-tab ${tab.isActive ? 'active' : ''}`}
              aria-current={tab.isActive ? 'page' : undefined}
              style={{ position: 'relative' }}
            >
              <div style={{ position: 'relative', display: 'inline-block' }}>
                <Icon className="w-5 h-5 mb-1" aria-hidden="true" />
                {Boolean(tab.badge && tab.badge > 0) && (
                  <span aria-label={`${tab.badge} waiting for approval`} style={{
                    position: 'absolute',
                    top: '-4px',
                    right: '-6px',
                    background: '#b45309',
                    color: '#fff',
                    fontSize: '11px',
                    fontWeight: 700,
                    width: '15px',
                    height: '15px',
                    borderRadius: '50%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    lineHeight: 1
                  }}>
                    {tab.badge}
                  </span>
                )}
              </div>
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}

export default function App() {
  useEscapeClosesModals();
  const [authState, setAuthState] = useState<'loading' | 'unauthenticated' | 'authenticated'>('loading');
  const [practiceName, setPracticeName] = useState('');
  const [practitionerName, setPractitionerName] = useState('');

  useEffect(() => {
    fetch('/auth/me')
      .then(r => r.json())
      .then(data => {
        setAuthState(data?.authenticated ? 'authenticated' : 'unauthenticated');
      })
      .catch(() => {
        setAuthState('unauthenticated');
      });
  }, []);

  useEffect(() => {
    if (authState !== 'authenticated') return;
    fetch('/api/admin/settings')
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (data && typeof data === 'object') {
          if (data.practiceName) {
            setPracticeName(data.practiceName);
            document.title = `${data.practiceName} · Admin`;
          }
          if (data.practitionerName !== undefined) setPractitionerName(data.practitionerName || '');
        }
      })
      .catch(() => {});
  }, [authState]);

  const [isOffline, setIsOffline] = useState(typeof navigator !== 'undefined' && !navigator.onLine);

  useEffect(() => {
    const update = () => setIsOffline(!navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  const handleLogout = async () => {
    try {
      await fetch('/auth/logout', { method: 'POST' });
    } catch {}
    // Remove the offline copy of appointment and client data from this device.
    try {
      if ('caches' in window) await caches.delete('admin-api-snapshot');
      navigator.serviceWorker?.controller?.postMessage({ type: 'CLEAR_ADMIN_CACHE' });
    } catch {}
    setAuthState('unauthenticated');
  };

  if (authState === 'loading') {
    return (
      <ThemeProvider>
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg)', color: 'var(--mut)' }}>
          Checking session...
        </div>
      </ThemeProvider>
    );
  }

  if (authState === 'unauthenticated') {
    return (
      <ThemeProvider>
        <AdminLogin onSuccess={() => setAuthState('authenticated')} />
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider>
      <BrowserRouter basename="/adminme">
        <div className="app-layout">
          <Navigation
            onLogout={handleLogout}
            practiceName={practiceName}
            practitionerName={practitionerName}
          />
          <main className="main-content">
            {isOffline && (
              <div role="status" className="status-banner-warning">
                You are offline. Showing the last saved copy. Changes will not be saved until you are back online.
              </div>
            )}
            <Routes>
              <Route path="/" element={<TodayPage />} />
              <Route path="/calendar" element={<CalendarPage />} />
              <Route path="/intake" element={<IntakePage />} />
              <Route path="/clients" element={<ClientsPage />} />
              <Route path="/content" element={<ContentPage />} />
              <Route path="/money" element={<MoneyPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" element={<TodayPage />} />
            </Routes>
          </main>
        </div>
      </BrowserRouter>
    </ThemeProvider>
  );
}
