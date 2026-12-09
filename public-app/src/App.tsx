import { useState, useEffect } from 'react';
import LandingPage, { type PublicPage } from './LandingPage';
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

export default function App() {
  const [currentPage, setCurrentPage] = useState<PublicPage>(() => getInitialPage());
  const [step, setStep] = useState<number>(() => getInitialStep());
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

  const [config, setConfig] = useState<any>(() => ({
    practiceName: 'YerasWEg Psychology Practice',
    practitionerName: 'Dr. Hana Almaz',
    practitionerCredentials: 'Licensed Clinical Psychologist',
    practitionerImageUrl: '',
    accentColor: (typeof window !== 'undefined' && localStorage.getItem('yw_public_accent')) || '#214335',
    quote: 'Healing begins when we find a space to speak without fear of judgment.',
    quoteAuthor: 'Dr. Hana Almaz, Clinical Psychologist',
    bio: 'A dedicated, confidential therapeutic practice providing compassionate clinical care and psychoeducation in Addis Ababa.',
    locationText: 'Bulgaria area, near the African Union, Addis Ababa',
    contactPhone: '',
    contactEmail: '',
    googleMapsUrl: '',
    shiftStart: '09:00',
    shiftEnd: '17:00',
    workingHours: {},
    durationsOffered: [60],
    hourlyRateEtb: 1200,
    schedulingFeePercent: 25,
    feeEtb: 300,
    rescheduleLeadTimeDays: 7,
    cancellationPolicyText: '',
    trainingPosters: [],
    paymentAccounts: [],
  }));

  useEffect(() => {
    applyPublicAccentPalette(config.accentColor, theme === 'dark');
  }, [config.accentColor, theme]);

  const [selectedSlot, setSelectedSlot] = useState<any | null>(null);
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

  // Check patient auth on mount so user state is known on the landing page as well as portal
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

  // Sync patientView & routes if navigated via popstate (browser back/forward)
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
        if (data && data.practiceName) {
          setConfig(data);

          // Dynamically reflect practice name in document title
          document.title = `${data.practiceName} · Clinical Psychology Practice`;

          // Dynamically reflect icon in favicon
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
            localStorage.setItem('yw_public_accent', data.accentColor);
            applyPublicAccentPalette(data.accentColor, theme === 'dark');
          }
        }
      })
      .catch(err => {
        console.warn('Using default config fallback:', err);
      });
  }, []);

  const handleSelectConvention = (pref: TimeConvention) => {
    setTimeConvention(pref);
    setStoredTimeConvention(pref);
    setStep(2); // Advance to Calendar/Timeline
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBookingSuccess = (result: any) => {
    setBookingResult(result);
    setStep(4); // Advance to Confirmation
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartBooking = () => {
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', '/book');
    }
    setStep(1); // Step 1: Choose time convention
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (isNavigatingToAdmin) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', background: 'var(--sand-50, #fbfaf8)', color: 'var(--forest-900, #14241e)', fontFamily: 'sans-serif' }}>
        <p style={{ fontSize: '1.05rem', fontWeight: 600 }}>Opening YerasWEg Clinical Admin...</p>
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
          <p style={{ color: 'var(--mut)', fontSize: '14px' }}>Connecting to Patient Sanctuary...</p>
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
              title="Return to Practice Sanctuary"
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
                {config.practiceName && !config.practiceName.trim().toLowerCase().startsWith('yerasweg')
                  ? config.practiceName.trim().slice(0, 2).toUpperCase()
                  : 'YW'}
              </div>
              <div className="brand-text">
                <span className="brand-name">{config.practiceName || 'YerasWEg'}</span>
                <span className="brand-sub">Addis Ababa · In-Person Therapy</span>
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
                <span>Sanctuary</span>
              </button>
            </div>
          </header>

          {/* MAIN STEP BODY */}
          <main className="walkthrough-main-content">
            {/* STEP 1: TIME CONVENTION PICKER (PAGE NEXT TO BOOK NOW) */}
            {step === 1 && (
              <TimeConventionPicker
                currentPref={timeConvention}
                onSelect={handleSelectConvention}
                onBack={handleBackToSanctuary}
              />
            )}

            {/* STEP 2: CALENDAR & TIMELINE SLOTS */}
            {step === 2 && (
              <CalendarTimelinePicker
                timeConvention={timeConvention}
                shiftStart={config.shiftStart || '09:00'}
                shiftEnd={config.shiftEnd || '17:00'}
                durationMin={config.durationsOffered?.[0] || 60}
                selectedSlot={selectedSlot}
                onSelectSlot={(slot) => setSelectedSlot(slot)}
                onRemoveSlot={() => setSelectedSlot(null)}
                onContinue={() => setStep(3)}
                onBack={() => setStep(1)}
                onChangeConvention={() => setIsConventionModalOpen(true)}
              />
            )}

            {/* STEP 3: DETAILS & PAYMENT INSTRUCTIONS */}
            {step === 3 && selectedSlot && (
              <BookingPaymentForm
                slot={selectedSlot}
                timeConvention={timeConvention}
                feeEtb={config.feeEtb || 300}
                paymentAccounts={config.paymentAccounts || []}
                onSuccess={handleBookingSuccess}
                onBack={() => setStep(2)}
                onOpenConventionModal={() => setIsConventionModalOpen(true)}
              />
            )}

            {/* STEP 4: CONFIRMATION SCREEN */}
            {step === 4 && bookingResult && (
              <BookingConfirmation
                bookingResult={bookingResult}
                timeConvention={timeConvention}
                locationText={config.locationText || 'Bulgaria area, near African Union, Addis Ababa'}
                practiceName={config.practiceName || 'YerasWEg Psychology Practice'}
                practitionerName={config.practitionerName || 'Dr. Hana Almaz'}
                durationMin={config.durationsOffered?.[0] || 60}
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

      {/* 2. UNIVERSAL ETHIOPIAN & GREGORIAN POPUP MODAL (ACCESSIBLE FROM ANYWHERE) */}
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
