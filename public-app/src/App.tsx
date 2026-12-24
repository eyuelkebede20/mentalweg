import { loadPendingHold } from './utils/pendingHold';
import { useState, useEffect } from 'react';
import LandingPage, { type PublicPage, type PracticeConfig } from './LandingPage';
import TimeConventionPicker from './components/TimeConventionPicker';
import CalendarTimelinePicker from './components/CalendarTimelinePicker';
import BookingPaymentForm from './components/BookingPaymentForm';
import BookingConfirmation from './components/BookingConfirmation';
import TimeConventionModal from './components/TimeConventionModal';
import ClientPortal from './components/ClientPortal';
import PatientAuthPage from './components/PatientAuthPage';
import PatientDashboard from './components/PatientDashboard';
import { type TimeConvention, getStoredTimeConvention, setStoredTimeConvention } from './utils/ethiopianTime';
import { applyPublicAccentPalette } from './utils/themePalette';
import { deriveBrandInitials, formatProviderLabels, interpolateSiteTokens } from '../../src/utils/siteTokens';
import { Clock, Globe, ArrowLeft, Check, Moon, Sun } from 'lucide-react';
import './LandingPage.css';

const getInitialPage = (): PublicPage => {
  if (typeof window === 'undefined') return 'sanctuary';
  const path = window.location.pathname.toLowerCase();
  if (path.startsWith('/workshops')) return 'workshops';
  if (path.startsWith('/articles') || path.startsWith('/insights') || path.startsWith('/blog')) return 'articles';
  if (path.startsWith('/resources') || path.startsWith('/materials') || path.startsWith('/tools')) return 'resources';
  return 'sanctuary';
};

const getInitialStep = (): number => {
  if (typeof window === 'undefined') return 0;
  if (window.location.pathname.startsWith('/book')) return 1;
  return 0;
};

const EMPTY_CONFIG: PracticeConfig = {
  practiceName: '',
  iconUrl: '',
  practitionerName: '',
  practitionerCredentials: '',
  practitionerImageUrl: '',
  accentColor: (typeof window !== 'undefined' && localStorage.getItem('practice_public_accent')) || '#214335',
  quote: '',
  quoteAuthor: '',
  bio: '',
  locationText: '',
  contactPhone: '',
  contactEmail: '',
  googleMapsUrl: '',
  shiftStart: '09:00',
  shiftEnd: '17:00',
  workingHours: {},
  durationsOffered: [60],
  hourlyRateEtb: 0,
  schedulingFeePercent: 0,
  feeEtb: 0,
  rescheduleLeadTimeDays: 7,
  cancellationPolicyText: '',
  trainingPosters: [],
  paymentAccounts: [],
};

export default function App() {
  const [currentPage, setCurrentPage] = useState<PublicPage>(() => getInitialPage());
  const [step, setStep] = useState<number>(() => (loadPendingHold() ? 3 : getInitialStep()));
  const [chosenDuration, setChosenDuration] = useState<number | null>(() => loadPendingHold()?.durationMin ?? null);
  const [timeConvention, setTimeConvention] = useState<TimeConvention>(() => getStoredTimeConvention());
  const [isConventionModalOpen, setIsConventionModalOpen] = useState<boolean>(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('theme');
    if (saved === 'dark' || saved === 'light') return saved;
    return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.body.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
  }, [theme]);

  // Immediate unregister & reload if public-app service worker intercepted /adminme
  const isNavigatingToAdmin = typeof window !== 'undefined' && (
    window.location.pathname.startsWith('/adminme')
  );

  useEffect(() => {
    if (isNavigatingToAdmin) {
      const targetUrl = window.location.pathname === '/adminme' ? '/adminme/' : window.location.pathname;
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.getRegistrations().then(async regs => {
          await Promise.all(regs.map(reg => reg.unregister()));
          window.location.replace(targetUrl);
        }).catch(() => {
          window.location.replace(targetUrl);
        });
      } else {
        window.location.replace(targetUrl);
      }
    }
  }, [isNavigatingToAdmin]);

  const toggleTheme = () => {
    setTheme(prev => (prev === 'dark' ? 'light' : 'dark'));
  };

  const [config, setConfig] = useState<PracticeConfig>(EMPTY_CONFIG);
  const [configLoaded, setConfigLoaded] = useState<boolean>(false);

  useEffect(() => {
    applyPublicAccentPalette(config.accentColor, theme === 'dark');
  }, [config.accentColor, theme]);

  const [selectedSlot, setSelectedSlot] = useState<any | null>(() => {
    const pending = loadPendingHold();
    return pending ? { startUtc: pending.startUtc, durationMin: pending.durationMin } : null;
  });
  const [bookingResult, setBookingResult] = useState<any | null>(null);

  // Check if viewing a verified client portal link: /m/:token or ?m=:token
  const getVerifiedToken = () => {
    if (typeof window === 'undefined') return null;
    const match = window.location.pathname.match(/^\/m\/([a-zA-Z0-9_-]+)/);
    if (match && match[1]) return match[1];
    const q = new URLSearchParams(window.location.search).get('m');
    return q || null;
  };

  const [verifiedToken, setVerifiedToken] = useState<string | null>(getVerifiedToken);

  // Hidden Client Portal detection: /client, /client/login, /portal, /patient, /login, /signin, /signup
  const isPatientPath = typeof window !== 'undefined' && (
    window.location.pathname.startsWith('/client') ||
    window.location.pathname.startsWith('/portal') ||
    window.location.pathname.startsWith('/patient') ||
    window.location.pathname.startsWith('/login') ||
    window.location.pathname.startsWith('/signin') ||
    window.location.pathname.startsWith('/signup')
  );

  const [patientView, setPatientView] = useState<boolean>(isPatientPath);
  const [patientUser, setPatientUser] = useState<any | null>(null);
  const [checkingPatientAuth, setCheckingPatientAuth] = useState<boolean>(true);

  useEffect(() => {
    fetch('/api/patient/me')
      .then(r => r.json())
      .then(data => {
        if (data && data.authenticated && data.client) {
          setPatientUser(data.client);
        } else {
          setPatientUser(null);
        }
      })
      .catch(() => setPatientUser(null))
      .finally(() => setCheckingPatientAuth(false));
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      const rawPath = window.location.pathname.toLowerCase();
      const isPatient = (
        rawPath.startsWith('/client') ||
        rawPath.startsWith('/portal') ||
        rawPath.startsWith('/patient') ||
        rawPath.startsWith('/login') ||
        rawPath.startsWith('/signin') ||
        rawPath.startsWith('/signup')
      );
      setPatientView(isPatient);
      setVerifiedToken(getVerifiedToken());

      if (!isPatient && !getVerifiedToken()) {
        if (rawPath.startsWith('/book')) {
          setStep(1);
        } else {
          setStep(0);
          if (rawPath.startsWith('/workshops')) setCurrentPage('workshops');
          else if (rawPath.startsWith('/articles') || rawPath.startsWith('/insights') || rawPath.startsWith('/blog')) setCurrentPage('articles');
          else if (rawPath.startsWith('/resources') || rawPath.startsWith('/materials') || rawPath.startsWith('/tools')) setCurrentPage('resources');
          else setCurrentPage('sanctuary');
        }
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleNavigatePage = (page: PublicPage) => {
    setStep(0);
    setCurrentPage(page);
    if (typeof window !== 'undefined') {
      const targetPath = page === 'sanctuary' ? '/' : `/${page}`;
      window.history.pushState({}, '', targetPath);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleBackToSanctuary = () => {
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', '/');
    }
    setStep(0);
    setCurrentPage('sanctuary');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const getPatientMode = (): 'login' | 'signup' | 'forgot' | 'reset' => {
    if (typeof window === 'undefined') return 'login';
    const path = window.location.pathname;
    if (path.includes('/signup')) return 'signup';
    if (path.includes('/forgot')) return 'forgot';
    if (path.includes('/reset')) return 'reset';
    return 'login';
  };

  const getResetTokenFromUrl = (): string => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('token') || '';
  };

  // Load practice config from API with cache-busting to immediately reflect branding updates
  useEffect(() => {
    fetch(`/api/public/config?_t=${Date.now()}`, { cache: 'no-store' })
      .then(r => r.json())
      .then(data => {
        if (data && typeof data === 'object') {
          setConfig(data);
          const suffix = (data.siteContent?.pageTitleSuffix || '').trim();
          const name = (data.practiceName || '').trim();
          if (name) {
            document.title = suffix ? `${name} · ${suffix}` : name;
          }

          if (data.iconUrl) {
            let link = document.querySelector("link[rel~='icon']") as HTMLLinkElement;
            if (!link) {
              link = document.createElement('link');
              link.rel = 'icon';
              document.head.appendChild(link);
            }
            link.href = data.iconUrl.startsWith('/') ? data.iconUrl : `/${data.iconUrl}`;
          }

          if (data.accentColor) {
            localStorage.setItem('practice_public_accent', data.accentColor);
            applyPublicAccentPalette(data.accentColor, theme === 'dark');
          }
        }
      })
      .catch(err => {
        console.warn('Could not load config:', err);
      })
      .finally(() => {
        setConfigLoaded(true);
      });
  }, []);

  const handleSelectConvention = (pref: TimeConvention) => {
    setTimeConvention(pref);
    setStoredTimeConvention(pref);
    setStep(2);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBookingSuccess = (result: any) => {
    setBookingResult(result);
    setStep(4);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartBooking = () => {
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', '/book');
    }
    setStep(1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const durations: number[] = config.durationsOffered?.length ? config.durationsOffered : [60];
  const primaryDuration = durations.includes(chosenDuration ?? 0) ? chosenDuration! : durations[0];
  const chosenFee = config.feesByDuration?.[primaryDuration] ?? config.feeEtb ?? 0;
  const tokenValues = {
    practice: config.practiceName,
    practitioner: config.practitionerName,
    city: config.siteContent?.city || '',
    location: config.locationText,
    duration: primaryDuration,
    rate: config.hourlyRateEtb,
    fee: chosenFee,
    providers: formatProviderLabels(config.paymentAccounts),
  };

  const brandInitials = deriveBrandInitials(config.practiceName);
  const brandSubtitle = interpolateSiteTokens(config.siteContent?.brandSubtitle, tokenValues).trim();

  if (isNavigatingToAdmin) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', background: 'var(--sand-50, #fbfaf8)', color: 'var(--forest-900, #14241e)', fontFamily: 'sans-serif' }}>
        <p style={{ fontSize: '1.05rem', fontWeight: 600 }}>Opening Practice Admin...</p>
      </div>
    );
  }

  // Render Verified Client Portal if accessed via private token link
  if (verifiedToken) {
    return (
      <div className="app-shell" data-theme={theme}>
        <ClientPortal
          token={verifiedToken}
          timeConvention={timeConvention}
          onToggleConvention={() => {
            const next = timeConvention === 'ethiopian' ? 'gregorian' : 'ethiopian';
            setTimeConvention(next);
            setStoredTimeConvention(next);
          }}
          onBackToHome={() => {
            if (typeof window !== 'undefined') {
              window.history.pushState({}, '', '/');
            }
            setVerifiedToken(null);
            setStep(0);
          }}
        />
      </div>
    );
  }

  // Render Hidden Patient Portal: Login / Signup / Dashboard
  if (patientView) {
    if (checkingPatientAuth) {
      return (
        <div className="app-shell" data-theme={theme} style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <p style={{ color: 'var(--mut)', fontSize: '14px' }}>Loading...</p>
        </div>
      );
    }

    if (patientUser) {
      return (
        <div className="app-shell" data-theme={theme}>
          <PatientDashboard
            timeConvention={timeConvention}
            onToggleConvention={() => {
              const next = timeConvention === 'ethiopian' ? 'gregorian' : 'ethiopian';
              setTimeConvention(next);
              setStoredTimeConvention(next);
            }}
            onLogout={() => {
              setPatientUser(null);
              setPatientView(false);
              if (typeof window !== 'undefined') {
                window.history.pushState({}, '', '/');
              }
            }}
          />
        </div>
      );
    }

    return (
      <div className="app-shell" data-theme={theme}>
        <PatientAuthPage
          initialMode={getPatientMode()}
          resetToken={getResetTokenFromUrl()}
          onSuccessLogin={(client) => setPatientUser(client)}
          onBackToSanctuary={() => {
            setPatientView(false);
            if (typeof window !== 'undefined') {
              window.history.pushState({}, '', '/');
            }
          }}
        />
      </div>
    );
  }

  if (!configLoaded) {
    return (
      <div className="app-shell" data-theme={theme} style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p style={{ color: 'var(--mut)', fontSize: '14px' }}>Loading...</p>
      </div>
    );
  }

  return (
    <div className="app-shell" data-theme={theme}>
      {/* 1. PERSISTENT AMBIENT BACKDROP ACROSS THE ENTIRE WALKTHROUGH */}
      {step > 0 && (
        <div className="static-ambient-backdrop walkthrough-ambient" aria-hidden="true">
          <div className="ambient-radial-glow ambient-glow-1" />
          <div className="ambient-radial-glow ambient-glow-2" />
          <div className="ambient-radial-glow ambient-glow-3" />
          <div className="ambient-texture-overlay" />
        </div>
      )}

      {/* STEP 0: DEDICATED SANCTUARY PAGES */}
      {step === 0 && (
        <LandingPage
          config={config}
          onBook={handleStartBooking}
          theme={theme}
          onToggleTheme={toggleTheme}
          currentPage={currentPage}
          onNavigatePage={handleNavigatePage}
        />
      )}

      {/* STEPS 1-4: CONSISTENT WALKTHROUGH EXPERIENCE */}
      {step > 0 && (
        <div className="walkthrough-shell">
          {/* TOP WALKTHROUGH NAVIGATION BAR */}
          <header className="walkthrough-navbar">
            <div
              className="walkthrough-brand"
              onClick={handleBackToSanctuary}
              role="button"
              tabIndex={0}
              title="Return Home"
            >
              {config.iconUrl ? (
                <img
                  src={config.iconUrl.startsWith('/') ? config.iconUrl : `/${config.iconUrl}`}
                  alt={config.practiceName || 'Logo'}
                  className="brand-emblem brand-emblem-img"
                  style={{ width: '36px', height: '36px', borderRadius: '50%', objectFit: 'cover' }}
                  onError={(e) => {
                    (e.currentTarget as HTMLElement).style.display = 'none';
                    const parent = e.currentTarget.parentElement;
                    if (parent) {
                      const fallback = parent.querySelector('.brand-emblem-fallback');
                      if (fallback) (fallback as HTMLElement).style.display = 'flex';
                    }
                  }}
                />
              ) : null}
              <div
                className="brand-emblem brand-emblem-fallback"
                style={{ display: config.iconUrl ? 'none' : 'flex' }}
              >
                {brandInitials}
              </div>
              <div className="brand-text">
                {config.practiceName && <span className="brand-name">{config.practiceName}</span>}
                {brandSubtitle && <span className="brand-sub">{brandSubtitle}</span>}
              </div>
            </div>

            {/* Stepper Progress Indicator */}
            <div className="walkthrough-stepper" aria-label="Booking walkthrough progress">
              <div className={`stepper-node ${step === 1 ? 'active' : step > 1 ? 'completed' : ''}`}>
                <span className="node-circle">
                  {step > 1 ? <Check className="w-3.5 h-3.5" /> : '1'}
                </span>
                <span className="node-text">Convention</span>
              </div>

              <span className="stepper-track-divider" />

              <div className={`stepper-node ${step === 2 ? 'active' : step > 2 ? 'completed' : ''}`}>
                <span className="node-circle">
                  {step > 2 ? <Check className="w-3.5 h-3.5" /> : '2'}
                </span>
                <span className="node-text">Select Slot</span>
              </div>

              <span className="stepper-track-divider" />

              <div className={`stepper-node ${step === 3 ? 'active' : step > 3 ? 'completed' : ''}`}>
                <span className="node-circle">
                  {step > 3 ? <Check className="w-3.5 h-3.5" /> : '3'}
                </span>
                <span className="node-text">Details & Payment</span>
              </div>

              <span className="stepper-track-divider" />

              <div className={`stepper-node ${step === 4 ? 'active completed' : ''}`}>
                <span className="node-circle">
                  {step === 4 ? <Check className="w-3.5 h-3.5" /> : '4'}
                </span>
                <span className="node-text">Confirmed</span>
              </div>
            </div>

            {/* Top Right Actions: Ethiopian / Gregorian Switcher + Dark Mode Toggle + Exit */}
            <div className="walkthrough-nav-actions">
              <button
                type="button"
                className="theme-toggle-btn"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>

              <button
                type="button"
                className="nav-convention-pill-btn"
                onClick={() => setIsConventionModalOpen(true)}
                title="Open Ethiopian vs Gregorian Clock Display Switcher"
              >
                <div className="pill-icon-circle">
                  {timeConvention === 'ethiopian' ? (
                    <Clock className="w-4 h-4 text-emerald" />
                  ) : (
                    <Globe className="w-4 h-4 text-emerald" />
                  )}
                </div>
                <div className="pill-text-col">
                  <span className="pill-eyebrow">Display Clock</span>
                  <span className="pill-val">
                    {timeConvention === 'ethiopian' ? 'የኢትዮጵያ ሰዓት' : 'GMT+3 (Gregorian)'}
                  </span>
                </div>
                <span className="pill-change-cue">Change ▾</span>
              </button>

              <button
                type="button"
                className="nav-exit-sanctuary-btn"
                onClick={handleBackToSanctuary}
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Home</span>
              </button>
            </div>
          </header>

          {/* MAIN STEP BODY */}
          <main className="walkthrough-main-content">
            {step === 1 && (
              <TimeConventionPicker
                currentPref={timeConvention}
                onSelect={handleSelectConvention}
                onBack={handleBackToSanctuary}
              />
            )}

            {step === 2 && durations.length > 1 && (
              <div className="duration-choice" role="group" aria-label="Session length">
                {durations.map(d => (
                  <button
                    key={d}
                    type="button"
                    className={d === primaryDuration ? 'btn-primary' : 'btn-secondary'}
                    aria-pressed={d === primaryDuration}
                    onClick={() => {
                      setChosenDuration(d);
                      setSelectedSlot(null);
                    }}
                  >
                    {d} minutes · fee ETB {config.feesByDuration?.[d] ?? chosenFee}
                  </button>
                ))}
              </div>
            )}

            {step === 2 && (
              <CalendarTimelinePicker
                timeConvention={timeConvention}
                shiftStart={config.shiftStart || '09:00'}
                shiftEnd={config.shiftEnd || '17:00'}
                durationMin={primaryDuration}
                subtitleText={interpolateSiteTokens(config.siteContent?.bookingSlotSubtitle, tokenValues)}
                selectedSlot={selectedSlot}
                onSelectSlot={(slot) => setSelectedSlot(slot)}
                onRemoveSlot={() => setSelectedSlot(null)}
                onContinue={() => setStep(3)}
                onBack={() => setStep(1)}
                onChangeConvention={() => setIsConventionModalOpen(true)}
              />
            )}

            {step === 3 && selectedSlot && (
              <BookingPaymentForm
                slot={selectedSlot}
                timeConvention={timeConvention}
                feeEtb={chosenFee}
                consentText={config.consentText}
                cancellationPolicyText={config.cancellationPolicyText}
                locationText={config.locationText}
                contactPhone={config.contactPhone}
                contactEmail={config.contactEmail}
                lateNoticeHours={config.lateNoticeHours}
                paymentAccounts={config.paymentAccounts || []}
                practitionerName={config.practitionerName}
                subtitleText={interpolateSiteTokens(config.siteContent?.bookingPaymentSubtitle, tokenValues)}
                privacyNote={interpolateSiteTokens(config.siteContent?.bookingPrivacyNote, tokenValues)}
                onSuccess={handleBookingSuccess}
                onBack={() => setStep(2)}
                onOpenConventionModal={() => setIsConventionModalOpen(true)}
              />
            )}

            {step === 4 && bookingResult && (
              <BookingConfirmation
                bookingResult={bookingResult}
                timeConvention={timeConvention}
                locationText={config.locationText || ''}
                practiceName={config.practiceName || ''}
                practitionerName={config.practitionerName || ''}
                durationMin={primaryDuration}
                arriveNote={interpolateSiteTokens(config.siteContent?.confirmationArriveNote, tokenValues)}
                locationNote={interpolateSiteTokens(config.siteContent?.confirmationLocationNote, tokenValues)}
                privacyNote={interpolateSiteTokens(config.siteContent?.confirmationPrivacyNote, tokenValues)}
                onDone={() => {
                  setSelectedSlot(null);
                  setBookingResult(null);
                  handleBackToSanctuary();
                }}
                onOpenConventionModal={() => setIsConventionModalOpen(true)}
              />
            )}
          </main>
        </div>
      )}

      {/* 2. UNIVERSAL ETHIOPIAN & GREGORIAN POPUP MODAL */}
      <TimeConventionModal
        isOpen={isConventionModalOpen}
        currentPref={timeConvention}
        onSelect={(pref) => {
          setTimeConvention(pref);
          setStoredTimeConvention(pref);
        }}
        onClose={() => setIsConventionModalOpen(false)}
      />
    </div>
  );
}
