import React, { useState, useEffect } from 'react';
import { 
  Sparkles, 
  Clock, 
  CreditCard, 
  Image as ImageIcon, 
  Plus, 
  Trash2, 
  Check, 
  Upload, 
  AlertCircle,
  Calendar as CalendarIcon,
  Flag,
  Palette,
  GitCommit,
  Lock,
  Key,
  ShieldCheck,
  Eye,
  EyeOff,
  ExternalLink,
  Zap,
  CheckCircle2,
  XCircle,
  Globe
} from 'lucide-react';
import VersionBadge from '../components/VersionBadge';
import NotificationsSetup from '../components/NotificationsSetup';
import WebsiteTextTab, { EMPTY_SITE_CONTENT, type SiteContentState } from '../components/WebsiteTextTab';
import { useTheme } from '../context/ThemeContext';
import { deriveBrandInitials } from '../../../src/utils/siteTokens';

interface TrainingPoster {
  id: string;
  title: string;
  date: string;
  category: 'latest' | 'previous';
  imageUrl: string;
  description: string;
}

interface PaymentAccount {
  id: string;
  provider: string;
  accountNumber: string;
  holderName: string;
  instructions?: string;
  active: boolean;
}

interface HolidayItem {
  id: number;
  date: string;
  name: string;
  active: boolean;
}

function getLuminance(hex: string): number {
  const c = hex.replace('#', '');
  if (c.length !== 6) return 0.5;
  const r = parseInt(c.slice(0, 2), 16) / 255;
  const g = parseInt(c.slice(2, 4), 16) / 255;
  const b = parseInt(c.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export default function SettingsPage() {
  const [activeTab, setActiveTab] = useState<'profile' | 'website' | 'shift' | 'policies' | 'posters' | 'payments' | 'verifier' | 'holidays' | 'system'>('profile');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const { accentColor, setAccentColor, presets } = useTheme();

  // Profile & Landing Page Data
  const [practiceName, setPracticeName] = useState("");
  const [iconUrl, setIconUrl] = useState("");
  const [practitionerName, setPractitionerName] = useState("");
  const [practitionerCredentials, setPractitionerCredentials] = useState("");
  const [practitionerImageUrl, setPractitionerImageUrl] = useState("");
  const [quote, setQuote] = useState("");
  const [quoteAuthor, setQuoteAuthor] = useState("");
  const [bio, setBio] = useState("");
  const [locationText, setLocationText] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [googleMapsUrl, setGoogleMapsUrl] = useState("");
  const [siteContent, setSiteContent] = useState<SiteContentState>(EMPTY_SITE_CONTENT);

  // Shift & Hours Data
  const [shiftStart, setShiftStart] = useState("09:00");
  const [shiftEnd, setShiftEnd] = useState("17:00");
  const [durationsOffered, setDurationsOffered] = useState<number[]>([60, 90]);
  const [lateNoticeHours, setLateNoticeHours] = useState(3);
  const [hourlyRateEtb, setHourlyRateEtb] = useState(0);
  const [schedulingFeePercent, setSchedulingFeePercent] = useState(0);
  const [bufferMin, setBufferMin] = useState(10);
  const [holdDurationMin, setHoldDurationMin] = useState(20);
  const [workingHours, setWorkingHours] = useState<Record<string, Array<{ start: string; end: string }>>>({
    '1': [{ start: '09:00', end: '17:00' }],
    '2': [{ start: '09:00', end: '17:00' }],
    '3': [{ start: '09:00', end: '17:00' }],
    '4': [{ start: '09:00', end: '17:00' }],
    '5': [{ start: '09:00', end: '17:00' }],
    '6': [{ start: '09:00', end: '13:00' }],
  });

  // Cancellation & Reschedule Policies
  const [rescheduleLeadTimeDays, setRescheduleLeadTimeDays] = useState(7);
  const [rescheduleWindowWeeks, setRescheduleWindowWeeks] = useState(4);
  const [allowClientCancellation, setAllowClientCancellation] = useState(false);
  const [cancellationPolicyText, setCancellationPolicyText] = useState("");

  // Training Posters
  const [posters, setPosters] = useState<TrainingPoster[]>([]);
  const [newPosterModal, setNewPosterModal] = useState(false);
  const [posterForm, setPosterForm] = useState<TrainingPoster>({
    id: '',
    title: '',
    date: '',
    category: 'latest',
    imageUrl: '',
    description: '',
  });

  // Payment Accounts
  const [accounts, setAccounts] = useState<PaymentAccount[]>([]);

  // Autonomous Verifier Integration
  const [verifierBaseUrl, setVerifierBaseUrl] = useState("");
  const [verifierApiKey, setVerifierApiKey] = useState("");
  const [hasVerifierApiKey, setHasVerifierApiKey] = useState(false);
  const [verifierApiKeyMasked, setVerifierApiKeyMasked] = useState("");
  const [showApiKey, setShowApiKey] = useState(false);
  const [testingVerifier, setTestingVerifier] = useState(false);
  const [verifierTestResult, setVerifierTestResult] = useState<{ success: boolean; message: string; latencyMs?: number } | null>(null);

  // Holidays
  const [holidays, setHolidays] = useState<HolidayItem[]>([]);
  const [newHolidayDate, setNewHolidayDate] = useState('');
  const [newHolidayName, setNewHolidayName] = useState('');
  const [holidaySaving, setHolidaySaving] = useState(false);

  // Load current settings & holidays from backend
  const loadHolidays = () => {
    fetch('/api/admin/holidays')
      .then(res => res.json())
      .then(data => {
        if (Array.isArray(data)) setHolidays(data);
      })
      .catch(console.error);
  };

  useEffect(() => {
    setLoading(true);
    Promise.all([
      fetch('/api/admin/settings').then(r => r.json()),
      fetch('/api/admin/holidays').then(r => r.json()).catch(() => [])
    ])
      .then(([data, holis]) => {
        if (data) {
          if (data.practiceName !== undefined) setPracticeName(data.practiceName || '');
          if (data.iconUrl !== undefined) setIconUrl(data.iconUrl || '');
          if (data.practitionerName !== undefined) setPractitionerName(data.practitionerName || '');
          if (data.practitionerCredentials !== undefined) setPractitionerCredentials(data.practitionerCredentials || '');
          if (data.practitionerImageUrl !== undefined) setPractitionerImageUrl(data.practitionerImageUrl || '');
          if (data.accentColor) setAccentColor(data.accentColor);
          if (data.quote !== undefined) setQuote(data.quote || '');
          if (data.quoteAuthor !== undefined) setQuoteAuthor(data.quoteAuthor || '');
          if (data.bio !== undefined) setBio(data.bio || '');
          if (data.locationText !== undefined) setLocationText(data.locationText || '');
          if (data.contactPhone !== undefined) setContactPhone(data.contactPhone || '');
          if (data.contactEmail !== undefined) setContactEmail(data.contactEmail || '');
          if (data.googleMapsUrl !== undefined) setGoogleMapsUrl(data.googleMapsUrl || '');
          if (data.siteContent && typeof data.siteContent === 'object') {
            setSiteContent({ ...EMPTY_SITE_CONTENT, ...data.siteContent });
          }
          if (data.shiftStart) setShiftStart(data.shiftStart);
          if (data.shiftEnd) setShiftEnd(data.shiftEnd);
          if (Array.isArray(data.durationsOffered) && data.durationsOffered.length > 0) {
            setDurationsOffered(data.durationsOffered.map(Number));
          }
          if (data.lateNoticeHours !== undefined) setLateNoticeHours(data.lateNoticeHours);
          if (data.hourlyRateEtb !== undefined) setHourlyRateEtb(data.hourlyRateEtb);
          if (data.schedulingFeePercent !== undefined) setSchedulingFeePercent(data.schedulingFeePercent);
          if (data.bufferMin !== undefined) setBufferMin(data.bufferMin);
          if (data.holdDurationMin !== undefined) setHoldDurationMin(data.holdDurationMin);
          if (data.rescheduleLeadTimeDays !== undefined) setRescheduleLeadTimeDays(data.rescheduleLeadTimeDays);
          if (data.rescheduleWindowWeeks !== undefined) setRescheduleWindowWeeks(data.rescheduleWindowWeeks);
          if (data.allowClientCancellation !== undefined) setAllowClientCancellation(data.allowClientCancellation);
          if (data.cancellationPolicyText !== undefined) setCancellationPolicyText(data.cancellationPolicyText || '');
          if (data.workingHours) setWorkingHours(data.workingHours);
          if (data.trainingPosters) setPosters(data.trainingPosters);
          if (data.paymentAccounts) setAccounts(data.paymentAccounts);
          if (data.verifierBaseUrl !== undefined) setVerifierBaseUrl(data.verifierBaseUrl || '');
          if (data.verifierApiKey) setVerifierApiKey(data.verifierApiKey);
          if (data.hasVerifierApiKey !== undefined) setHasVerifierApiKey(Boolean(data.hasVerifierApiKey));
          if (data.verifierApiKeyMasked) setVerifierApiKeyMasked(data.verifierApiKeyMasked);
        }
        if (Array.isArray(holis)) {
          setHolidays(holis);
        }
        setLoading(false);
      })
      .catch(err => {
        setErrorMessage('Failed to load settings: ' + err.message);
        setLoading(false);
      });
  }, []);

  // Save Settings
  const handleSave = async () => {
    setSaving(true);
    setSaveMessage(null);
    setErrorMessage(null);

    try {
      const payload = {
        practiceName,
        iconUrl,
        practitionerName,
        practitionerCredentials,
        practitionerImageUrl,
        accentColor,
        quote,
        quoteAuthor,
        bio,
        locationText,
        contactPhone,
        contactEmail,
        googleMapsUrl,
        siteContent,
        shiftStart,
        shiftEnd,
        durationsOffered,
        lateNoticeHours,
        hourlyRateEtb,
        schedulingFeePercent,
        bufferMin,
        holdDurationMin,
        rescheduleLeadTimeDays,
        rescheduleWindowWeeks,
        allowClientCancellation,
        cancellationPolicyText,
        workingHours,
        trainingPosters: posters,
        paymentAccounts: accounts,
        verifierBaseUrl,
        verifierApiKey,
      };

      let res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok && res.status === 404) {
        res = await fetch('/api/admin/settings', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
      }

      if (res.ok) {
        setSaveMessage('All practice CMS settings saved and synchronized live.');
        setTimeout(() => setSaveMessage(null), 4000);
      } else {
        const err = await res.json().catch(() => ({}));
        setErrorMessage(err.error || `Failed to save settings (Status ${res.status}).`);
      }
    } catch (e: any) {
      setErrorMessage(e.message || 'Network error while saving settings.');
    } finally {
      setSaving(false);
    }
  };

  // Test Verifier Microservice Connection
  const handleTestVerifier = async () => {
    setTestingVerifier(true);
    setVerifierTestResult(null);
    try {
      const res = await fetch('/api/admin/verifier/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ baseUrl: verifierBaseUrl, apiKey: verifierApiKey }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setVerifierTestResult({
          success: true,
          latencyMs: data.latencyMs,
          message: `Connected! ${data.message} (${data.latencyMs}ms)`
        });
      } else {
        setVerifierTestResult({
          success: false,
          message: data.error || 'Failed to authenticate with Verifier microservice'
        });
      }
    } catch (err: any) {
      setVerifierTestResult({
        success: false,
        message: 'Network error reaching backend: ' + err.message
      });
    } finally {
      setTestingVerifier(false);
    }
  };

  // Preload Ethiopian Holidays
  const handlePreloadEthiopianHolidays = async () => {
    try {
      const res = await fetch('/api/admin/holidays/preload', { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        setHolidays(data.holidays || []);
        setSaveMessage('Standard Ethiopian public holidays preloaded successfully.');
        setTimeout(() => setSaveMessage(null), 4000);
      }
    } catch (err: any) {
      setErrorMessage(err.message);
    }
  };

  // Add Custom Holiday
  const handleAddHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newHolidayDate || !newHolidayName) return;

    setHolidaySaving(true);
    try {
      const res = await fetch('/api/admin/holidays', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: newHolidayDate, name: newHolidayName }),
      });
      if (res.ok) {
        setNewHolidayDate('');
        setNewHolidayName('');
        loadHolidays();
      } else {
        const err = await res.json();
        alert(err.error || 'Failed to add holiday');
      }
    } catch (err: any) {
      alert(err.message);
    } finally {
      setHolidaySaving(false);
    }
  };

  // Delete Holiday
  const handleDeleteHoliday = async (id: number) => {
    if (!confirm('Remove this holiday date?')) return;
    try {
      const res = await fetch(`/api/admin/holidays/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setHolidays(holidays.filter(h => h.id !== id));
      }
    } catch (err: any) {
      alert(err.message);
    }
  };

  // Upload image helper
  const handleFileUpload = async (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const base64 = reader.result as string;
          const res = await fetch('/api/admin/upload', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ imageBase64: base64, fileName: file.name }),
          });
          const data = await res.json();
          if (res.ok && data.url) {
            resolve(data.url);
          } else {
            reject(new Error(data.error || 'Upload failed'));
          }
        } catch (e) {
          reject(e);
        }
      };
      reader.onerror = () => reject(new Error('Failed to read file'));
      reader.readAsDataURL(file);
    });
  };

  // Add Poster
  const handleAddPoster = (e: React.FormEvent) => {
    e.preventDefault();
    if (!posterForm.title || !posterForm.imageUrl) {
      alert('Title and Image URL are required.');
      return;
    }
    const newPoster: TrainingPoster = {
      ...posterForm,
      id: `poster-${Date.now()}`,
    };
    setPosters([newPoster, ...posters]);
    setNewPosterModal(false);
    setPosterForm({ id: '', title: '', date: '', category: 'latest', imageUrl: '', description: '' });
  };

  const handleDeletePoster = (id: string) => {
    if (confirm('Delete this training poster?')) {
      setPosters(posters.filter(p => p.id !== id));
    }
  };

  const weekDayNames = [
    { key: '1', name: 'Monday' },
    { key: '2', name: 'Tuesday' },
    { key: '3', name: 'Wednesday' },
    { key: '4', name: 'Thursday' },
    { key: '5', name: 'Friday' },
    { key: '6', name: 'Saturday' },
    { key: '0', name: 'Sunday' },
  ];

  const isLowContrast = getLuminance(accentColor) > 0.65;

  if (loading) {
    return (
      <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--mut)' }}>
        <p>Loading CMS settings...</p>
      </div>
    );
  }

  return (
    <div className="admin-cms-page" style={{ padding: '1.5rem', maxWidth: '1000px', margin: '0 auto' }}>
      <header style={{ marginBottom: '1.5rem' }}>
        <h1 style={{ fontSize: '24px', margin: '0 0 6px', color: 'var(--ink)' }}>Practice CMS & Settings</h1>
        <p style={{ margin: 0, color: 'var(--mut)', fontSize: '14px' }}>
          Control landing page branding, color palette, shift hours, training posters, receiving payment accounts, and holidays.
        </p>
      </header>

      <div style={{ marginBottom: '1.5rem' }}>
        <NotificationsSetup />
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '8px', borderBottom: '1px solid var(--line)', paddingBottom: '12px', marginBottom: '20px', flexWrap: 'wrap' }}>
        <button
          onClick={() => setActiveTab('profile')}
          style={{
            background: activeTab === 'profile' ? 'var(--acc)' : 'var(--card)',
            color: activeTab === 'profile' ? 'var(--on-acc)' : 'var(--ink)',
            border: '1px solid var(--line)',
            padding: '8px 16px',
            borderRadius: '20px',
            cursor: 'pointer',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: '6px'
          }}
        >
          <Sparkles className="w-4 h-4" /> Branding & Color Palette
        </button>

        <button
          onClick={() => setActiveTab('website')}
          style={{
            background: activeTab === 'website' ? 'var(--acc)' : 'var(--card)',
            color: activeTab === 'website' ? 'var(--on-acc)' : 'var(--ink)',
            border: '1px solid var(--line)',
            padding: '8px 16px',
            borderRadius: '20px',
            cursor: 'pointer',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: '6px'
          }}
        >
          <Globe className="w-4 h-4" /> Website text
        </button>

        <button
          onClick={() => setActiveTab('shift')}
          style={{
            background: activeTab === 'shift' ? 'var(--acc)' : 'var(--card)',
            color: activeTab === 'shift' ? 'var(--on-acc)' : 'var(--ink)',
            border: '1px solid var(--line)',
            padding: '8px 16px',
            borderRadius: '20px',
            cursor: 'pointer',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: '6px'
          }}
        >
          <Clock className="w-4 h-4" /> Shift Times & Hours
        </button>

        <button
          onClick={() => setActiveTab('policies')}
          style={{
            background: activeTab === 'policies' ? 'var(--acc)' : 'var(--card)',
            color: activeTab === 'policies' ? 'var(--on-acc)' : 'var(--ink)',
            border: '1px solid var(--line)',
            padding: '8px 16px',
            borderRadius: '20px',
            cursor: 'pointer',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: '6px'
          }}
        >
          <Lock className="w-4 h-4" /> Reschedule & Cancellation Rules
        </button>

        <button
          onClick={() => setActiveTab('posters')}
          style={{
            background: activeTab === 'posters' ? 'var(--acc)' : 'var(--card)',
            color: activeTab === 'posters' ? 'var(--on-acc)' : 'var(--ink)',
            border: '1px solid var(--line)',
            padding: '8px 16px',
            borderRadius: '20px',
            cursor: 'pointer',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: '6px'
          }}
        >
          <ImageIcon className="w-4 h-4" /> Training Posters ({posters.length})
        </button>

        <button
          onClick={() => setActiveTab('payments')}
          style={{
            background: activeTab === 'payments' ? 'var(--acc)' : 'var(--card)',
            color: activeTab === 'payments' ? 'var(--on-acc)' : 'var(--ink)',
            border: '1px solid var(--line)',
            padding: '8px 16px',
            borderRadius: '20px',
            cursor: 'pointer',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: '6px'
          }}
        >
          <CreditCard className="w-4 h-4" /> Payment Accounts ({accounts.length})
        </button>

        <button
          onClick={() => setActiveTab('verifier')}
          style={{
            background: activeTab === 'verifier' ? 'var(--acc)' : 'var(--card)',
            color: activeTab === 'verifier' ? 'var(--on-acc)' : 'var(--ink)',
            border: '1px solid var(--line)',
            padding: '8px 16px',
            borderRadius: '20px',
            cursor: 'pointer',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: '6px'
          }}
        >
          <Key className="w-4 h-4" /> Verifier API ({verifierApiKey || hasVerifierApiKey ? 'Configured' : 'Unset'})
        </button>

        <button
          onClick={() => setActiveTab('holidays')}
          style={{
            background: activeTab === 'holidays' ? 'var(--acc)' : 'var(--card)',
            color: activeTab === 'holidays' ? 'var(--on-acc)' : 'var(--ink)',
            border: '1px solid var(--line)',
            padding: '8px 16px',
            borderRadius: '20px',
            cursor: 'pointer',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: '6px'
          }}
        >
          <CalendarIcon className="w-4 h-4" /> Holidays & Days Off ({holidays.length})
        </button>

        <button
          onClick={() => setActiveTab('system')}
          style={{
            background: activeTab === 'system' ? 'var(--acc)' : 'var(--card)',
            color: activeTab === 'system' ? 'var(--on-acc)' : 'var(--ink)',
            border: '1px solid var(--line)',
            padding: '8px 16px',
            borderRadius: '20px',
            cursor: 'pointer',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: '6px'
          }}
        >
          <GitCommit className="w-4 h-4" /> System & Git Version
        </button>
      </div>

      {saveMessage && (
        <div style={{ background: 'var(--accbg)', border: '1px solid var(--acc)', color: 'var(--acct)', padding: '12px 16px', borderRadius: '8px', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Check className="w-5 h-5" />
          <span>{saveMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div style={{ background: 'var(--danger-bg)', border: '1px solid var(--danger)', color: 'var(--danger)', padding: '12px 16px', borderRadius: '8px', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <AlertCircle className="w-5 h-5" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* TAB 1: LANDING PAGE & BRANDING */}
      {activeTab === 'profile' && (
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', padding: '1.75rem', borderRadius: '12px', marginBottom: '1.5rem' }}>
          <h2 style={{ fontSize: '18px', marginTop: 0, marginBottom: '1.25rem', color: 'var(--ink)' }}>Clinical Identity & Color Palette</h2>

          {/* COLOR PALETTE SELECTOR CARD */}
          <div style={{ background: 'var(--off)', border: '1px solid var(--line)', borderRadius: '10px', padding: '1.25rem', marginBottom: '1.75rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
              <Palette className="w-4 h-4" style={{ color: 'var(--acc)' }} />
              <label className="admin-label" style={{ margin: 0 }}>Practice Accent Palette</label>
            </div>
            <p style={{ margin: '0 0 12px', fontSize: '13px', color: 'var(--mut)' }}>
              Selecting an accent color immediately customizes the admin dashboard and public appointment portal.
            </p>

            {/* Curated Presets */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '10px', marginBottom: '1rem' }}>
              {presets.map(p => {
                const isSelected = accentColor.toLowerCase() === p.hex.toLowerCase();
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setAccentColor(p.hex)}
                    style={{
                      background: 'var(--card)',
                      border: `2px solid ${isSelected ? 'var(--acc)' : 'var(--line)'}`,
                      borderRadius: '8px',
                      padding: '8px 10px',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'flex-start',
                      gap: '6px',
                      textAlign: 'left',
                      transition: 'all 0.15s ease',
                      boxShadow: isSelected ? '0 0 0 3px var(--acc-glow)' : 'none'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', width: '100%' }}>
                      <span style={{ width: '16px', height: '16px', borderRadius: '50%', background: p.hex, display: 'inline-block', flexShrink: 0 }} />
                      <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--ink)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {p.name}
                      </span>
                    </div>
                    <span style={{ fontSize: '11px', color: 'var(--mut)', lineHeight: 1.2 }}>
                      {p.hex}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Custom Hex & Color Picker */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <input
                  type="color"
                  value={accentColor}
                  onChange={e => setAccentColor(e.target.value)}
                  style={{ width: '42px', height: '38px', padding: '2px', border: '1px solid var(--input-border)', borderRadius: '8px', cursor: 'pointer', background: 'var(--card)' }}
                  title="Pick custom color"
                />
                <input
                  type="text"
                  value={accentColor}
                  onChange={e => setAccentColor(e.target.value)}
                  className="admin-input"
                  style={{ width: '110px', fontFamily: 'monospace', fontWeight: 600 }}
                  placeholder="#24574a"
                />
              </div>

              {/* Interactive Live Preview Box */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 12px', background: 'var(--card)', border: '1px solid var(--line)', borderRadius: '8px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '11px', color: 'var(--mut)', fontWeight: 600 }}>LIVE PREVIEW:</span>
                <button
                  type="button"
                  style={{ background: 'var(--acc)', color: 'var(--on-acc)', border: 'none', padding: '4px 10px', borderRadius: '6px', fontSize: '12px', fontWeight: 600 }}
                >
                  Action
                </button>
                <span style={{ background: 'var(--accbg)', color: 'var(--acct)', padding: '3px 8px', borderRadius: '12px', fontSize: '11px', fontWeight: 600 }}>
                  Confirmed
                </span>
                <span style={{ fontSize: '12px', color: 'var(--acc)', fontWeight: 700 }}>
                  ETB {hourlyRateEtb.toLocaleString()}
                </span>
              </div>
            </div>

            {isLowContrast && (
              <div style={{ marginTop: '10px', fontSize: '12px', color: 'var(--danger)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <AlertCircle className="w-4 h-4" />
                <span>Notice: This shade has high brightness. In light mode, ensure adequate contrast for white button text.</span>
              </div>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px', marginBottom: '1.5rem' }}>
            <div className="admin-form-group">
              <label className="admin-label" htmlFor="f-settings-practice-name">Practice Name</label>
              <input id="f-settings-practice-name"
                type="text"
                value={practiceName}
                onChange={e => setPracticeName(e.target.value)}
                className="admin-input"
              />
            </div>

            <div className="admin-form-group">
              <label className="admin-label">Practice Icon / Logo URL</label>
              <div style={{ display: 'flex', gap: '8px' }}>
                <input
                  type="text"
                  placeholder="https://... or upload file"
                  value={iconUrl}
                  onChange={e => setIconUrl(e.target.value)}
                  className="admin-input"
                  style={{ flex: 1 }}
                />
                <label style={{ padding: '8px 14px', background: 'var(--off)', border: '1px solid var(--line)', borderRadius: '8px', cursor: 'pointer', display: 'flex', alignItems: 'center', fontSize: '13px', fontWeight: 600, color: 'var(--ink)' }}>
                  <Upload className="w-4 h-4 mr-1.5 inline" /> Upload
                  <input
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        try {
                          const url = await handleFileUpload(file);
                          setIconUrl(url);
                        } catch (err: any) {
                          alert('Upload error: ' + err.message);
                        }
                      }
                    }}
                  />
                </label>
              </div>

              {/* Live Icon & Emblem Preview */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginTop: '10px', padding: '10px 14px', background: 'var(--off)', borderRadius: '8px', border: '1px solid var(--line)' }}>
                <div style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '50%',
                  overflow: 'hidden',
                  background: 'var(--accbg)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 700,
                  color: 'var(--acc)',
                  border: '1px solid var(--line)',
                  fontSize: '15px',
                  flexShrink: 0
                }}>
                  {iconUrl ? (
                    <img
                      src={iconUrl.startsWith('/') ? iconUrl : `/${iconUrl}`}
                      alt="Brand preview"
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      onError={(e) => {
                        (e.currentTarget as HTMLElement).style.display = 'none';
                        const parent = e.currentTarget.parentElement;
                        if (parent) parent.innerText = deriveBrandInitials(practiceName);
                      }}
                    />
                  ) : (
                    deriveBrandInitials(practiceName)
                  )}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--ink)' }}>
                    {practiceName || 'My Practice'}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--mut)' }}>
                    {iconUrl ? 'Custom Icon / Logo applied' : 'Fallback initials emblem active'}
                  </div>
                </div>
                <a
                  href="/"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '5px',
                    fontSize: '12px',
                    color: 'var(--acc)',
                    textDecoration: 'none',
                    fontWeight: 600,
                    padding: '6px 12px',
                    borderRadius: '6px',
                    background: 'var(--card)',
                    border: '1px solid var(--line)',
                    whiteSpace: 'nowrap'
                  }}
                  title="Open public website in a new tab to see live changes"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Preview Main Page ↗</span>
                </a>
              </div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '20px', marginBottom: '1.5rem' }}>
            <div className="admin-form-group">
              <label className="admin-label" htmlFor="f-settings-lead-practitioner-name">Lead Practitioner Name</label>
              <input id="f-settings-lead-practitioner-name"
                type="text"
                value={practitionerName}
                onChange={e => setPractitionerName(e.target.value)}
                className="admin-input"
              />
            </div>
            <div className="admin-form-group">
              <label className="admin-label" htmlFor="f-settings-credentials-title">Credentials / Title</label>
              <input id="f-settings-credentials-title"
                type="text"
                value={practitionerCredentials}
                onChange={e => setPractitionerCredentials(e.target.value)}
                className="admin-input"
              />
            </div>
            <div className="admin-form-group">
              <label className="admin-label">Practitioner Portrait URL (Optional)</label>
              <div style={{ display: 'flex', gap: '8px' }}>
                <input
                  type="text"
                  placeholder="https://... or upload portrait"
                  value={practitionerImageUrl}
                  onChange={e => setPractitionerImageUrl(e.target.value)}
                  className="admin-input"
                  style={{ flex: 1 }}
                />
                <label style={{ padding: '8px 14px', background: 'var(--off)', border: '1px solid var(--line)', borderRadius: '8px', cursor: 'pointer', display: 'flex', alignItems: 'center', fontSize: '13px', fontWeight: 600, color: 'var(--ink)' }}>
                  <Upload className="w-4 h-4 mr-1.5 inline" /> Upload
                  <input
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        try {
                          const url = await handleFileUpload(file);
                          setPractitionerImageUrl(url);
                        } catch (err: any) {
                          alert('Upload error: ' + err.message);
                        }
                      }
                    }}
                  />
                </label>
              </div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '20px', marginBottom: '1.5rem' }}>
            <div className="admin-form-group">
              <label className="admin-label" htmlFor="f-settings-public-contact-phone-optional">Public Contact Phone (Optional)</label>
              <input id="f-settings-public-contact-phone-optional"
                type="text"
                placeholder="+251..."
                value={contactPhone}
                onChange={e => setContactPhone(e.target.value)}
                className="admin-input"
              />
            </div>
            <div className="admin-form-group">
              <label className="admin-label" htmlFor="f-settings-public-contact-email-optional">Public Contact Email (Optional)</label>
              <input id="f-settings-public-contact-email-optional"
                type="email"
                placeholder="contact@example.com"
                value={contactEmail}
                onChange={e => setContactEmail(e.target.value)}
                className="admin-input"
              />
            </div>
            <div className="admin-form-group">
              <label className="admin-label" htmlFor="f-settings-google-maps-link-optional">Google Maps Link (Optional)</label>
              <input id="f-settings-google-maps-link-optional"
                type="url"
                placeholder="https://maps.google.com/..."
                value={googleMapsUrl}
                onChange={e => setGoogleMapsUrl(e.target.value)}
                className="admin-input"
              />
            </div>
          </div>

          <div className="admin-form-group" style={{ marginBottom: '1.5rem' }}>
            <label className="admin-label" htmlFor="f-settings-practitioner-quotation-featured-on-landi">Practitioner Quotation (Featured on Landing Page)</label>
            <textarea id="f-settings-practitioner-quotation-featured-on-landi"
              rows={3}
              value={quote}
              onChange={e => setQuote(e.target.value)}
              className="admin-textarea"
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '20px', marginBottom: '1.5rem' }}>
            <div className="admin-form-group">
              <label className="admin-label" htmlFor="f-settings-quote-author-clinical-title">Quote Author / Clinical Title</label>
              <input id="f-settings-quote-author-clinical-title"
                type="text"
                value={quoteAuthor}
                onChange={e => setQuoteAuthor(e.target.value)}
                className="admin-input"
              />
            </div>
            <div className="admin-form-group">
              <label className="admin-label" htmlFor="f-settings-location-directions">Location Directions</label>
              <input id="f-settings-location-directions"
                type="text"
                value={locationText}
                onChange={e => setLocationText(e.target.value)}
                className="admin-input"
              />
            </div>
          </div>

          <div className="admin-form-group" style={{ marginBottom: '1rem' }}>
            <label className="admin-label" htmlFor="f-settings-bio-clinical-philosophy">Bio / Clinical Philosophy</label>
            <textarea id="f-settings-bio-clinical-philosophy"
              rows={3}
              value={bio}
              onChange={e => setBio(e.target.value)}
              className="admin-textarea"
            />
          </div>
        </div>
      )}

      {/* TAB 1.5: WEBSITE TEXT */}
      {activeTab === 'website' && (
        <WebsiteTextTab siteContent={siteContent} onChange={setSiteContent} />
      )}

      {/* TAB 2: SHIFT TIMES & WORKING HOURS */}
      {activeTab === 'shift' && (
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', padding: '1.75rem', borderRadius: '12px', marginBottom: '1.5rem' }}>
          <h2 style={{ fontSize: '18px', marginTop: 0, marginBottom: '1.25rem', color: 'var(--ink)' }}>Shift Times & Scheduling Rules</h2>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', marginBottom: '1.75rem', background: 'var(--off)', padding: '1.25rem', borderRadius: '10px', border: '1px solid var(--line)' }}>
            <div>
              <label className="admin-label" htmlFor="f-settings-standard-shift-start">Standard Shift Start</label>
              <input id="f-settings-standard-shift-start"
                type="time"
                value={shiftStart}
                onChange={e => setShiftStart(e.target.value)}
                className="admin-input"
              />
              <span style={{ fontSize: '12px', color: 'var(--mut)', marginTop: '4px', display: 'block' }}>Default: 09:00 AM</span>
            </div>

            <div>
              <label className="admin-label" htmlFor="f-settings-standard-shift-end">Standard Shift End</label>
              <input id="f-settings-standard-shift-end"
                type="time"
                value={shiftEnd}
                onChange={e => setShiftEnd(e.target.value)}
                className="admin-input"
              />
              <span style={{ fontSize: '12px', color: 'var(--mut)', marginTop: '4px', display: 'block' }}>Default: 04:00 PM (16:00)</span>
            </div>

            <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="admin-label">Session lengths offered</legend>
              {[60, 90].map(d => (
                <label key={d} style={{ display: 'flex', gap: '8px', alignItems: 'center', minHeight: '32px' }}>
                  <input
                    type="checkbox"
                    checked={durationsOffered.includes(d)}
                    onChange={e => {
                      const next = e.target.checked
                        ? [...durationsOffered, d].sort((a, b) => a - b)
                        : durationsOffered.filter(x => x !== d);
                      if (next.length > 0) setDurationsOffered(next);
                    }}
                  />
                  <span>{d} minutes</span>
                </label>
              ))}
            </fieldset>

            <div>
              <label className="admin-label" htmlFor="f-settings-late-notice">Late booking warning (hours before start)</label>
              <input id="f-settings-late-notice" type="number" min={0} max={72} value={lateNoticeHours} onChange={e => setLateNoticeHours(Number(e.target.value))} className="admin-input" />
            </div>

            <div>
              <label className="admin-label" htmlFor="f-settings-session-rate-etb">Session Rate (ETB)</label>
              <input id="f-settings-session-rate-etb"
                type="number"
                value={hourlyRateEtb}
                onChange={e => setHourlyRateEtb(Number(e.target.value))}
                className="admin-input"
              />
            </div>

            <div>
              <label className="admin-label" htmlFor="f-settings-scheduling-fee">Scheduling Fee (%)</label>
              <input id="f-settings-scheduling-fee"
                type="number"
                value={schedulingFeePercent}
                onChange={e => setSchedulingFeePercent(Number(e.target.value))}
                className="admin-input"
              />
              <span style={{ fontSize: '12px', color: 'var(--acc)', fontWeight: 600, marginTop: '4px', display: 'block' }}>
                Upfront Fee: ETB {Math.round(hourlyRateEtb * (schedulingFeePercent / 100))}
              </span>
            </div>
          </div>

          <h3 style={{ fontSize: '16px', marginBottom: '10px', color: 'var(--ink)' }}>Weekly Working Hours Schedule</h3>
          <div style={{ border: '1px solid var(--line)', borderRadius: '8px', overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', background: 'var(--card)' }}>
              <thead>
                <tr style={{ background: 'var(--off)', borderBottom: '1px solid var(--line)', textAlign: 'left', color: 'var(--mut)', fontSize: '13px' }}>
                  <th style={{ padding: '10px 14px' }}>Day</th>
                  <th style={{ padding: '10px 14px' }}>Active?</th>
                  <th style={{ padding: '10px 14px' }}>Start</th>
                  <th style={{ padding: '10px 14px' }}>End</th>
                </tr>
              </thead>
              <tbody>
                {weekDayNames.map(wd => {
                  const daySlot = (workingHours[wd.key] && workingHours[wd.key][0]) || null;
                  const isActive = daySlot !== null;

                  return (
                    <tr key={wd.key} style={{ borderBottom: '1px solid var(--line)' }}>
                      <td style={{ padding: '10px 14px', fontWeight: 600 }}>{wd.name}</td>
                      <td style={{ padding: '10px 14px' }}>
                        <input
                          type="checkbox"
                          checked={isActive}
                          onChange={e => {
                            const updated = { ...workingHours };
                            if (e.target.checked) {
                              updated[wd.key] = [{ start: shiftStart, end: shiftEnd }];
                            } else {
                              delete updated[wd.key];
                            }
                            setWorkingHours(updated);
                          }}
                        />
                      </td>
                      <td style={{ padding: '10px 14px' }}>
                        <input
                          type="time"
                          disabled={!isActive}
                          value={daySlot?.start || shiftStart}
                          onChange={e => {
                            const updated = { ...workingHours };
                            if (updated[wd.key] && updated[wd.key][0]) {
                              updated[wd.key][0].start = e.target.value;
                              setWorkingHours(updated);
                            }
                          }}
                          className="admin-input"
                          style={{ maxWidth: '140px', padding: '6px 10px', opacity: isActive ? 1 : 0.4 }}
                        />
                      </td>
                      <td style={{ padding: '10px 14px' }}>
                        <input
                          type="time"
                          disabled={!isActive}
                          value={daySlot?.end || shiftEnd}
                          onChange={e => {
                            const updated = { ...workingHours };
                            if (updated[wd.key] && updated[wd.key][0]) {
                              updated[wd.key][0].end = e.target.value;
                              setWorkingHours(updated);
                            }
                          }}
                          className="admin-input"
                          style={{ maxWidth: '140px', padding: '6px 10px', opacity: isActive ? 1 : 0.4 }}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: CANCELLATION & RESCHEDULE POLICIES */}
      {activeTab === 'policies' && (
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', padding: '1.75rem', borderRadius: '12px', marginBottom: '1.5rem' }}>
          <div style={{ marginBottom: '1.5rem' }}>
            <h2 style={{ fontSize: '18px', margin: '0 0 6px', color: 'var(--ink)', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Lock className="w-5 h-5 text-acc" /> Cancellation & Rescheduling Governance
            </h2>
            <p style={{ margin: 0, color: 'var(--mut)', fontSize: '14px', lineHeight: 1.5 }}>
              Define when client self-service rescheduling and cancellations become inactive. As the therapist/admin, you can always manually move or cancel any appointment directly from your Calendar at any time.
            </p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px', marginBottom: '1.5rem' }}>
            {/* Cutoff Lead Time */}
            <div style={{ background: 'var(--off)', padding: '1.25rem', borderRadius: '10px', border: '1px solid var(--line)' }}>
              <label className="admin-label" style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '14px', fontWeight: 700 }}>
                <Lock className="w-4 h-4 text-acc" /> Cutoff Lead Time (Lock Threshold)
              </label>
              <p style={{ fontSize: '12px', color: 'var(--mut)', margin: '4px 0 12px' }}>
                Appointments within this window cannot be rescheduled or cancelled online by clients. The action becomes inactive.
              </p>
              
              <div style={{ display: 'flex', gap: '8px', marginBottom: '10px', flexWrap: 'wrap' }}>
                {[
                  { days: 3, label: '3 Days (72h)' },
                  { days: 7, label: '7 Days (1 Wk)' },
                  { days: 14, label: '14 Days (2 Wks)' }
                ].map(preset => (
                  <button
                    key={preset.days}
                    type="button"
                    onClick={() => setRescheduleLeadTimeDays(preset.days)}
                    style={{
                      background: rescheduleLeadTimeDays === preset.days ? 'var(--acc)' : 'var(--card)',
                      color: rescheduleLeadTimeDays === preset.days ? 'var(--on-acc)' : 'var(--ink)',
                      border: '1px solid var(--line)',
                      padding: '4px 10px',
                      borderRadius: '6px',
                      fontSize: '12px',
                      fontWeight: 600,
                      cursor: 'pointer'
                    }}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={rescheduleLeadTimeDays}
                  onChange={e => setRescheduleLeadTimeDays(Math.max(0, parseInt(e.target.value) || 0))}
                  className="admin-input"
                  style={{ width: '90px', fontWeight: 700 }}
                />
                <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--ink)' }}>Days before appointment</span>
              </div>
            </div>

            {/* Reschedule Horizon Window */}
            <div style={{ background: 'var(--off)', padding: '1.25rem', borderRadius: '10px', border: '1px solid var(--line)' }}>
              <label className="admin-label" style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '14px', fontWeight: 700 }}>
                <CalendarIcon className="w-4 h-4 text-acc" /> Maximum Reschedule Forward Window
              </label>
              <p style={{ fontSize: '12px', color: 'var(--mut)', margin: '4px 0 12px' }}>
                How far into the future a verified client can move their session.
              </p>

              <div style={{ display: 'flex', gap: '8px', marginBottom: '10px', flexWrap: 'wrap' }}>
                {[
                  { weeks: 2, label: '2 Weeks' },
                  { weeks: 4, label: '4 Weeks' },
                  { weeks: 8, label: '8 Weeks' }
                ].map(preset => (
                  <button
                    key={preset.weeks}
                    type="button"
                    onClick={() => setRescheduleWindowWeeks(preset.weeks)}
                    style={{
                      background: rescheduleWindowWeeks === preset.weeks ? 'var(--acc)' : 'var(--card)',
                      color: rescheduleWindowWeeks === preset.weeks ? 'var(--on-acc)' : 'var(--ink)',
                      border: '1px solid var(--line)',
                      padding: '4px 10px',
                      borderRadius: '6px',
                      fontSize: '12px',
                      fontWeight: 600,
                      cursor: 'pointer'
                    }}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <input
                  type="number"
                  min={1}
                  max={24}
                  value={rescheduleWindowWeeks}
                  onChange={e => setRescheduleWindowWeeks(Math.max(1, parseInt(e.target.value) || 1))}
                  className="admin-input"
                  style={{ width: '90px', fontWeight: 700 }}
                />
                <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--ink)' }}>Weeks into the future</span>
              </div>
            </div>
          </div>

          {/* Cancellation Permission Toggle */}
          <div style={{ background: 'var(--off)', padding: '1.25rem', borderRadius: '10px', border: '1px solid var(--line)', marginBottom: '1.5rem' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', margin: 0 }}>
              <input
                type="checkbox"
                checked={allowClientCancellation}
                onChange={e => setAllowClientCancellation(e.target.checked)}
                style={{ width: '18px', height: '18px', accentColor: 'var(--acc)' }}
              />
              <div>
                <strong style={{ fontSize: '14px', color: 'var(--ink)' }}>
                  Allow Verified Clients to Directly Cancel Online (Outside Cutoff)
                </strong>
                <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--mut)' }}>
                  Default is disabled: clients can only reschedule or must contact you directly to cancel. This prevents sudden empty slots.
                </p>
              </div>
            </label>
          </div>

          {/* Policy Text & Client Banner Preview */}
          <div style={{ marginBottom: '1.5rem' }}>
            <label className="admin-label" htmlFor="f-settings-policy-message-displayed-to-clients-show">
              Policy Message Displayed to Clients (Shown when within cutoff or upon lock)
            </label>
            <textarea id="f-settings-policy-message-displayed-to-clients-show"
              rows={2}
              value={cancellationPolicyText}
              onChange={e => setCancellationPolicyText(e.target.value)}
              className="admin-textarea"
              style={{ minHeight: '70px', marginBottom: '12px' }}
            />

            {/* Live Client Portal Preview */}
            <div style={{ border: '1px dashed var(--line)', borderRadius: '10px', padding: '14px', background: 'var(--card)' }}>
              <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--mut)', textTransform: 'uppercase', letterSpacing: '0.05em', display: 'block', marginBottom: '8px' }}>
                Client Portal Preview (When inside {rescheduleLeadTimeDays}-day lock threshold)
              </span>
              <div style={{ background: 'var(--danger-bg)', border: '1px solid #fed7d7', borderRadius: '8px', padding: '12px', display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                <Lock className="w-5 h-5" style={{ color: 'var(--danger)', flexShrink: 0, marginTop: '2px' }} />
                <div>
                  <strong style={{ fontSize: '13px', color: '#9b2c2c', display: 'block' }}>
                    Rescheduling & Cancellation Inactive
                  </strong>
                  <p style={{ margin: '4px 0 0', fontSize: '12px', color: '#742a2a', lineHeight: 1.4 }}>
                    {cancellationPolicyText || `Appointments cannot be rescheduled or cancelled within ${rescheduleLeadTimeDays} days of the scheduled time. Please contact the practice directly.`}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: TRAINING POSTERS */}
      {activeTab === 'posters' && (
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', padding: '1.75rem', borderRadius: '12px', marginBottom: '1.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '10px' }}>
            <div>
              <h2 style={{ fontSize: '18px', margin: 0, color: 'var(--ink)' }}>Training Posters & Workshops</h2>
              <p style={{ margin: '4px 0 0', color: 'var(--mut)', fontSize: '13px' }}>
                Manage latest training announcements and previous workshop posters shown on the landing page.
              </p>
            </div>
            <button
              onClick={() => setNewPosterModal(true)}
              style={{
                background: 'var(--acc)',
                color: 'var(--on-acc)',
                border: 'none',
                padding: '8px 16px',
                borderRadius: '8px',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <Plus className="w-4 h-4" /> Add New Poster
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '20px' }}>
            {posters.map(p => (
              <div key={p.id} style={{ border: '1px solid var(--line)', borderRadius: '10px', overflow: 'hidden', background: 'var(--card)', display: 'flex', flexDirection: 'column' }}>
                <img src={p.imageUrl} alt={p.title} style={{ width: '100%', height: '160px', objectFit: 'cover' }} />
                <div style={{ padding: '12px', flex: 1, display: 'flex', flexDirection: 'column' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <span style={{ fontSize: '11px', fontWeight: 700, color: p.category === 'latest' ? 'var(--acc)' : 'var(--mut)' }}>
                      {p.category.toUpperCase()} · {p.date}
                    </span>
                    <button
                      onClick={() => handleDeletePoster(p.id)}
                      style={{ background: 'transparent', border: 'none', color: 'var(--danger)', cursor: 'pointer', padding: 0 }}
                      title="Delete poster"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <h4 style={{ margin: '0 0 6px', fontSize: '15px', color: 'var(--ink)' }}>{p.title}</h4>
                  <p style={{ margin: 0, fontSize: '13px', color: 'var(--mut)', flex: 1 }}>{p.description}</p>
                </div>
              </div>
            ))}
          </div>

          {/* New Poster Modal */}
          {newPosterModal && (
            <div className="admin-modal-backdrop">
              <div className="admin-modal-card" role="dialog" aria-modal="true" style={{ padding: '2rem', maxWidth: '520px', width: '100%', maxHeight: '90vh', overflowY: 'auto' }}>
                <h3 style={{ margin: '0 0 1rem', color: 'var(--ink)' }}>Add New Training Poster</h3>
                <form onSubmit={handleAddPoster}>
                  <div className="admin-form-group">
                    <label className="admin-label" htmlFor="f-settings-title">Title</label>
                    <input id="f-settings-title"
                      type="text"
                      required
                      value={posterForm.title}
                      onChange={e => setPosterForm({ ...posterForm, title: e.target.value })}
                      className="admin-input"
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '1rem' }}>
                    <div>
                      <label className="admin-label" htmlFor="f-settings-date-period">Date / Period</label>
                      <input id="f-settings-date-period"
                        type="text"
                        placeholder="e.g. Nov 2026"
                        required
                        value={posterForm.date}
                        onChange={e => setPosterForm({ ...posterForm, date: e.target.value })}
                        className="admin-input"
                      />
                    </div>
                    <div>
                      <label className="admin-label" htmlFor="f-settings-category">Category</label>
                      <select id="f-settings-category"
                        value={posterForm.category}
                        onChange={e => setPosterForm({ ...posterForm, category: e.target.value as any })}
                        className="admin-select"
                      >
                        <option value="latest">Latest Poster</option>
                        <option value="previous">Previous Workshop</option>
                      </select>
                    </div>
                  </div>

                  <div className="admin-form-group">
                    <label className="admin-label">Poster Image URL</label>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <input
                        type="text"
                        placeholder="https://... or upload image"
                        required
                        value={posterForm.imageUrl}
                        onChange={e => setPosterForm({ ...posterForm, imageUrl: e.target.value })}
                        className="admin-input"
                        style={{ flex: 1 }}
                      />
                      <label style={{ padding: '8px 12px', background: 'var(--off)', border: '1px solid var(--line)', borderRadius: '8px', cursor: 'pointer', display: 'flex', alignItems: 'center', fontSize: '13px', fontWeight: 600 }}>
                        <Upload className="w-4 h-4 mr-1 inline" />
                        <input
                          type="file"
                          accept="image/*"
                          style={{ display: 'none' }}
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              try {
                                const url = await handleFileUpload(file);
                                setPosterForm({ ...posterForm, imageUrl: url });
                              } catch (err: any) {
                                alert('Upload error: ' + err.message);
                              }
                            }
                          }}
                        />
                      </label>
                    </div>
                  </div>

                  <div className="admin-form-group" style={{ marginBottom: '1.5rem' }}>
                    <label className="admin-label" htmlFor="f-settings-workshop-description">Workshop Description</label>
                    <textarea id="f-settings-workshop-description"
                      rows={3}
                      value={posterForm.description}
                      onChange={e => setPosterForm({ ...posterForm, description: e.target.value })}
                      className="admin-textarea"
                    />
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                    <button type="button" onClick={() => setNewPosterModal(false)} style={{ padding: '8px 16px', borderRadius: '8px', border: '1px solid var(--line)', background: 'var(--card)', color: 'var(--ink)', cursor: 'pointer' }}>
                      Cancel
                    </button>
                    <button type="submit" style={{ padding: '8px 16px', borderRadius: '8px', border: 'none', background: 'var(--acc)', color: 'var(--on-acc)', fontWeight: 600, cursor: 'pointer' }}>
                      Add Poster
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: PAYMENT ACCOUNTS */}
      {activeTab === 'payments' && (
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', padding: '1.75rem', borderRadius: '12px', marginBottom: '1.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '10px' }}>
            <div>
              <h2 style={{ fontSize: '18px', margin: 0, color: 'var(--ink)' }}>Receiving Payment Accounts</h2>
              <p style={{ color: 'var(--mut)', fontSize: '13px', margin: '4px 0 0' }}>
                Active accounts are shown to public clients on the payment step for transfer instructions.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <button
                onClick={() => {
                  const newAcc: PaymentAccount = {
                    id: `acc-${Date.now()}`,
                    provider: 'telebirr',
                    accountNumber: '',
                    holderName: practitionerName || '',
                    instructions: '',
                    active: true,
                  };
                  setAccounts([...accounts, newAcc]);
                }}
                style={{ background: 'var(--off)', color: 'var(--ink)', border: '1px solid var(--line)', padding: '8px 16px', borderRadius: '8px', cursor: 'pointer', fontSize: '13px', fontWeight: 600 }}
              >
                + Add Account
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                style={{ background: 'var(--acc)', color: 'var(--on-acc)', border: 'none', padding: '8px 16px', borderRadius: '8px', cursor: 'pointer', fontSize: '13px', fontWeight: 600 }}
              >
                {saving ? 'Saving...' : 'Confirm & Save Accounts'}
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {accounts.length === 0 && (
              <p style={{ color: 'var(--mut)', fontSize: '13px', fontStyle: 'italic', margin: '1rem 0' }}>
                No payment accounts configured yet. Click "+ Add Account" to configure receiving accounts.
              </p>
            )}
            {accounts.map((acc, idx) => (
              <div key={acc.id} style={{ display: 'flex', flexDirection: 'column', gap: '8px', background: 'var(--off)', padding: '1rem', borderRadius: '8px', border: '1px solid var(--line)' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr 1fr 1fr auto', gap: '12px', alignItems: 'center' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: 'var(--mut)', cursor: 'pointer', userSelect: 'none' }}>
                    <input
                      type="checkbox"
                      checked={acc.active}
                      onChange={e => {
                        const copy = [...accounts];
                        copy[idx].active = e.target.checked;
                        setAccounts(copy);
                      }}
                      title="Active for public bookings"
                    />
                    Active
                  </label>
                  <select
                    value={acc.provider}
                    onChange={e => {
                      const copy = [...accounts];
                      copy[idx].provider = e.target.value;
                      setAccounts(copy);
                    }}
                    className="admin-select"
                  >
                    <option value="telebirr">Telebirr</option>
                    <option value="cbe">CBE Mobile</option>
                    <option value="cbebirr">CBE Birr</option>
                    <option value="dashen">Dashen Bank</option>
                    <option value="abyssinia">Bank of Abyssinia</option>
                  </select>
                  <input
                    type="text"
                    placeholder="Account holder name"
                    value={acc.holderName}
                    onChange={e => {
                      const copy = [...accounts];
                      copy[idx].holderName = e.target.value;
                      setAccounts(copy);
                    }}
                    className="admin-input"
                  />
                  <input
                    type="text"
                    placeholder="Account / Phone Number"
                    value={acc.accountNumber}
                    onChange={e => {
                      const copy = [...accounts];
                      copy[idx].accountNumber = e.target.value;
                      setAccounts(copy);
                    }}
                    className="admin-input"
                  />
                  <button
                    onClick={() => setAccounts(accounts.filter(a => a.id !== acc.id))}
                    style={{ background: 'transparent', border: 'none', color: 'var(--danger)', cursor: 'pointer', padding: '4px' }}
                    title="Remove account"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <input
                  type="text"
                  placeholder="Optional client instructions (e.g. Pay via Telebirr or CBE Birr and upload screenshot)"
                  value={acc.instructions || ''}
                  onChange={e => {
                    const copy = [...accounts];
                    copy[idx].instructions = e.target.value;
                    setAccounts(copy);
                  }}
                  className="admin-input"
                  style={{ fontSize: '12px', background: 'var(--card)' }}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4.5: VERIFIER MICROSERVICE INTEGRATION */}
      {activeTab === 'verifier' && (
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', padding: '1.75rem', borderRadius: '12px', marginBottom: '1.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '10px' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <ShieldCheck style={{ width: '20px', height: '20px', color: 'var(--acc)' }} />
                <h2 style={{ fontSize: '18px', margin: 0, color: 'var(--ink)' }}>Autonomous Verifier Integration</h2>
              </div>
              <p style={{ color: 'var(--mut)', fontSize: '13px', margin: '4px 0 0' }}>
                Connect to your standalone Verifier service to automatically validate patient scheduling fees.
              </p>
            </div>
            <button
              onClick={handleSave}
              disabled={saving}
              style={{
                background: 'var(--acc)',
                color: 'var(--on-acc)',
                border: 'none',
                padding: '8px 18px',
                borderRadius: '8px',
                cursor: 'pointer',
                fontSize: '13px',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              {saving ? 'Saving...' : 'Save API Settings'}
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.25rem', marginBottom: '1.5rem' }}>
            {/* Service URL */}
            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--ink)', marginBottom: '6px' }}>
                Verifier Microservice Base URL
              </label>
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <input
                  type="url"
                  value={verifierBaseUrl}
                  onChange={e => setVerifierBaseUrl(e.target.value)}
                  placeholder="https://verifier.example.com"
                  className="admin-input"
                  style={{ width: '100%', paddingRight: '40px' }}
                />
                <a
                  href={verifierBaseUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ position: 'absolute', right: '12px', color: 'var(--mut)', cursor: 'pointer' }}
                  title="Open Verifier in new tab"
                >
                  <ExternalLink style={{ width: '16px', height: '16px' }} />
                </a>
              </div>
              <span style={{ fontSize: '11px', color: 'var(--mut)', display: 'block', marginTop: '4px' }}>
                The canonical host URL for the standalone Verifier instance.
              </span>
            </div>

            {/* API Key */}
            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--ink)', marginBottom: '6px' }}>
                Verifier Application API Key
              </label>
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <input
                  type={showApiKey ? 'text' : 'password'}
                  value={verifierApiKey}
                  onChange={e => setVerifierApiKey(e.target.value)}
                  placeholder={hasVerifierApiKey ? `Configured (${verifierApiKeyMasked}) — enter new key to replace` : "Paste your Verifier API key (key_... or secret)"}
                  className="admin-input"
                  style={{ width: '100%', paddingRight: '40px', fontFamily: 'monospace' }}
                />
                <button
                  type="button"
                  onClick={() => setShowApiKey(!showApiKey)}
                  style={{ position: 'absolute', right: '10px', background: 'none', border: 'none', color: 'var(--mut)', cursor: 'pointer' }}
                  title={showApiKey ? 'Hide API key' : 'Show API key'}
                >
                  {showApiKey ? <EyeOff style={{ width: '16px', height: '16px' }} /> : <Eye style={{ width: '16px', height: '16px' }} />}
                </button>
              </div>
              <span style={{ fontSize: '11px', color: 'var(--mut)', display: 'block', marginTop: '4px' }}>
                Generate or retrieve this key from your Verifier Admin Console (/admin). Leave blank to use VERIFIER_API_KEY from .env.
              </span>
            </div>
          </div>

          {/* Connection Test Section */}
          <div style={{ background: 'var(--off)', border: '1px solid var(--line)', borderRadius: '10px', padding: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
              <div>
                <h4 style={{ margin: '0 0 4px', fontSize: '14px', color: 'var(--ink)' }}>Live Connection & Auth Probe</h4>
                <p style={{ margin: 0, fontSize: '12px', color: 'var(--mut)' }}>
                  Sends a real-time verification handshake to test payment authentication.
                </p>
              </div>
              <button
                type="button"
                onClick={handleTestVerifier}
                disabled={testingVerifier}
                style={{
                  background: 'var(--card)',
                  color: 'var(--ink)',
                  border: '1px solid var(--line)',
                  padding: '8px 16px',
                  borderRadius: '8px',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                <Zap style={{ width: '15px', height: '15px', color: 'var(--acc)' }} />
                {testingVerifier ? 'Probing...' : 'Test Connection'}
              </button>
            </div>

            {verifierTestResult && (
              <div
                style={{
                  marginTop: '12px',
                  padding: '10px 14px',
                  borderRadius: '8px',
                  fontSize: '12px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  background: verifierTestResult.success ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                  border: `1px solid ${verifierTestResult.success ? 'rgba(16, 185, 129, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`,
                  color: verifierTestResult.success ? '#10b981' : '#ef4444'
                }}
              >
                {verifierTestResult.success ? (
                  <CheckCircle2 style={{ width: '16px', height: '16px', flexShrink: 0 }} />
                ) : (
                  <XCircle style={{ width: '16px', height: '16px', flexShrink: 0 }} />
                )}
                <span>{verifierTestResult.message}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: HOLIDAYS & DAYS OFF */}
      {activeTab === 'holidays' && (
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', padding: '1.75rem', borderRadius: '12px', marginBottom: '1.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '10px' }}>
            <div>
              <h2 style={{ fontSize: '18px', margin: 0, color: 'var(--ink)' }}>Public Holidays & Days Off</h2>
              <p style={{ margin: '4px 0 0', color: 'var(--mut)', fontSize: '13px' }}>
                Blocked dates appear as "Off" to admin and "Unavailable" to public clients.
              </p>
            </div>
            <button
              onClick={handlePreloadEthiopianHolidays}
              style={{
                background: 'var(--off)',
                border: '1px solid var(--line)',
                padding: '7px 14px',
                borderRadius: '8px',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                color: 'var(--ink)'
              }}
            >
              <Flag className="w-3.5 h-3.5" /> Preload Ethiopian Holidays
            </button>
          </div>

          {/* Add Holiday Form */}
          <form onSubmit={handleAddHoliday} style={{ display: 'grid', gridTemplateColumns: '1fr 2fr auto', gap: '10px', alignItems: 'center', background: 'var(--off)', padding: '1rem', borderRadius: '8px', marginBottom: '1.5rem', border: '1px solid var(--line)' }}>
            <input
              type="date"
              required
              value={newHolidayDate}
              onChange={e => setNewHolidayDate(e.target.value)}
              className="admin-input"
            />
            <input
              type="text"
              required
              placeholder="Holiday or Closure Name (e.g. Meskel, Annual Leave)"
              value={newHolidayName}
              onChange={e => setNewHolidayName(e.target.value)}
              className="admin-input"
            />
            <button
              type="submit"
              disabled={holidaySaving}
              style={{
                background: 'var(--acc)',
                color: 'var(--on-acc)',
                border: 'none',
                padding: '9px 18px',
                borderRadius: '8px',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              {holidaySaving ? 'Adding...' : 'Add Date'}
            </button>
          </form>

          {/* Holidays List */}
          {holidays.length === 0 ? (
            <p style={{ textAlign: 'center', color: 'var(--mut)', padding: '1.5rem' }}>No holidays configured. Use "Preload" above to add standard Ethiopian public holidays.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {holidays.map(h => (
                <div key={h.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'var(--card)', border: '1px solid var(--line)', borderRadius: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <code style={{ background: 'var(--off)', padding: '3px 8px', borderRadius: '4px', fontSize: '13px', fontWeight: 600, color: 'var(--acc)' }}>
                      {h.date}
                    </code>
                    <strong style={{ fontSize: '14px', color: 'var(--ink)' }}>{h.name}</strong>
                  </div>
                  <button
                    onClick={() => handleDeleteHoliday(h.id)}
                    style={{ background: 'transparent', border: 'none', color: 'var(--danger)', cursor: 'pointer', padding: '4px' }}
                    title="Remove date"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 6: SYSTEM & GIT VERSION INFO */}
      {activeTab === 'system' && (
        <div>
          <div style={{ marginBottom: '1.25rem' }}>
            <h2 style={{ fontSize: '18px', margin: '0 0 4px', color: 'var(--ink)' }}>System Version & Git Information</h2>
            <p style={{ margin: 0, color: 'var(--mut)', fontSize: '13px' }}>
              Track the current build release, active Git commit ID, commit log message, branch, and runtime environment.
            </p>
          </div>
          <VersionBadge mode="detailed" />
        </div>
      )}

      {/* Primary Save Action */}
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1.5rem' }}>
        <button
          onClick={handleSave}
          disabled={saving}
          style={{
            background: 'var(--acc)',
            color: 'var(--on-acc)',
            border: 'none',
            padding: '12px 26px',
            borderRadius: '8px',
            fontSize: '15px',
            fontWeight: 700,
            cursor: 'pointer',
            boxShadow: '0 4px 14px rgba(0,0,0,0.12)',
            transition: 'background 0.15s ease'
          }}
        >
          {saving ? 'Saving Changes...' : 'Save All Changes'}
        </button>
      </div>
    </div>
  );
}
