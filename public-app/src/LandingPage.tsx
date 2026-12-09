import React, { useState, useEffect, useRef } from 'react';
import {
  Calendar,
  Clock,
  MapPin,
  Shield,
  Quote,
  CheckCircle2,
  BookOpen,
  ChevronDown,
  X,
  FileText,
  Moon,
  Sun,
  Eye,
  Download,
  FileDown,
  Menu,
  HeartHandshake,
  Compass,
  ArrowRight,
  ExternalLink
} from 'lucide-react';
import './LandingPage.css';
import { useAppVersion } from './utils/useAppVersion';
import { usePwaInstall } from './utils/usePwaInstall';
import { formatWorkingHoursSummary } from './utils/ethiopianTime';

export type PublicPage = 'sanctuary' | 'workshops' | 'articles' | 'resources';

export interface BlogPost {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  category: string;
  authorName: string;
  coverImageUrl?: string;
  readTimeMin: number;
  publishedAt: string;
  tags?: string;
}

export interface MaterialItem {
  id: string;
  title: string;
  description: string;
  fileUrl: string;
  fileName: string;
  fileSize: number;
  fileType: string;
  category: string;
  downloadCount: number;
}

interface Poster {
  id: string;
  title: string;
  date: string;
  category: 'latest' | 'previous';
  imageUrl: string;
  description: string;
}

interface PracticeConfig {
  practiceName: string;
  iconUrl?: string;
  practitionerName?: string;
  practitionerCredentials?: string;
  practitionerImageUrl?: string;
  accentColor?: string;
  quote: string;
  quoteAuthor: string;
  bio: string;
  locationText: string;
  contactPhone?: string;
  contactEmail?: string;
  googleMapsUrl?: string;
  shiftStart?: string;
  shiftEnd?: string;
  workingHours?: Record<string, Array<{ start: string; end: string }>>;
  durationsOffered?: number[];
  hourlyRateEtb: number;
  schedulingFeePercent: number;
  feeEtb: number;
  paymentAccounts?: Array<{ id: string; provider: string; active?: boolean }>;
  rescheduleLeadTimeDays?: number;
  cancellationPolicyText?: string;
  trainingPosters: Poster[];
}

interface Props {
  config: PracticeConfig;
  onBook: () => void;
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
  currentPage?: PublicPage;
  onNavigatePage?: (page: PublicPage) => void;
}

function formatFileSize(sizeOrBytes: string | number | undefined): string {
  if (!sizeOrBytes || sizeOrBytes === 0) return 'PDF Document';
  if (typeof sizeOrBytes === 'string') {
    const trimmed = sizeOrBytes.trim();
    if (!trimmed) return 'PDF Document';
    if (/^\d+$/.test(trimmed)) {
      return formatFileSize(Number(trimmed));
    }
    return trimmed;
  }
  if (!Number.isFinite(sizeOrBytes) || sizeOrBytes <= 0) return 'PDF Document';
  if (sizeOrBytes < 1024) return `${sizeOrBytes} B`;
  if (sizeOrBytes < 1024 * 1024) return `${Math.round(sizeOrBytes / 1024)} KB`;
  return `${(sizeOrBytes / (1024 * 1024)).toFixed(1)} MB`;
}

const CURRENT_YEAR = new Date().getFullYear();

export default function LandingPage({ 
  config, 
  onBook, 
  theme = 'light', 
  onToggleTheme,
  currentPage = 'sanctuary',
  onNavigatePage
}: Props) {
  const [internalPage, setInternalPage] = useState<PublicPage>(currentPage);
  const activePage = onNavigatePage ? currentPage : internalPage;

  const navigateTo = (page: PublicPage) => {
    if (onNavigatePage) {
      onNavigatePage(page);
    } else {
      setInternalPage(page);
      if (typeof window !== 'undefined') {
        const path = page === 'sanctuary' ? '/' : `/${page}`;
        window.history.pushState({}, '', path);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  };

  const [activePosterTab, setActivePosterTab] = useState<'latest' | 'previous'>('latest');
  const [selectedPoster, setSelectedPoster] = useState<Poster | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  // Blog and clinical materials states
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [loadingContent, setLoadingContent] = useState<boolean>(true);
  const [contentError, setContentError] = useState<string | null>(null);
  const [selectedPost, setSelectedPost] = useState<BlogPost | null>(null);
  const [activePostCategory, setActivePostCategory] = useState<string>('All');
  const [activeMaterialCategory, setActiveMaterialCategory] = useState<string>('All');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const appVersion = useAppVersion();
  const { canInstall, promptInstall } = usePwaInstall();
  const [showIosTip, setShowIosTip] = useState<boolean>(false);

  const selectedPosterRef = useRef<Poster | null>(null);
  const selectedPostRef = useRef<BlogPost | null>(null);
  const lastFocusedElRef = useRef<HTMLElement | null>(null);
  const posterModalRef = useRef<HTMLDivElement>(null);
  const articleModalRef = useRef<HTMLDivElement>(null);

  const openPosterModal = (poster: Poster) => {
    lastFocusedElRef.current = document.activeElement as HTMLElement;
    setSelectedPoster(poster);
  };

  const closePosterModal = () => {
    setSelectedPoster(null);
    if (lastFocusedElRef.current) {
      lastFocusedElRef.current.focus();
    }
  };

  const openPostModal = (post: BlogPost) => {
    lastFocusedElRef.current = document.activeElement as HTMLElement;
    setSelectedPost(post);
  };

  const closePostModal = () => {
    setSelectedPost(null);
    if (lastFocusedElRef.current) {
      lastFocusedElRef.current.focus();
    }
  };

  const handleModalTrapKeyDown = (
    e: React.KeyboardEvent,
    modalRef: React.RefObject<HTMLDivElement | null>,
    closeFn: () => void
  ) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      closeFn();
      return;
    }
    if (e.key === 'Tab' && modalRef.current) {
      const focusables = modalRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  // Trap initial focus on modal open
  useEffect(() => {
    if (selectedPoster && posterModalRef.current) {
      const focusable = posterModalRef.current.querySelector<HTMLElement>(
        'button:not([disabled]), [href], input, [tabindex]:not([tabindex="-1"])'
      );
      focusable?.focus();
    }
  }, [selectedPoster]);

  useEffect(() => {
    if (selectedPost && articleModalRef.current) {
      const focusable = articleModalRef.current.querySelector<HTMLElement>(
        'button:not([disabled]), [href], input, [tabindex]:not([tabindex="-1"])'
      );
      focusable?.focus();
    }
  }, [selectedPost]);

  // Keep refs in sync for event listeners
  useEffect(() => {
    selectedPosterRef.current = selectedPoster;
    selectedPostRef.current = selectedPost;
  }, [selectedPoster, selectedPost]);

  // Fetch published blog posts and patient materials dynamically (bypassing browser cache)
  const fetchPublicContent = async () => {
    setLoadingContent(true);
    setContentError(null);
    const ts = Date.now();
    try {
      const [postsRes, matsRes] = await Promise.all([
        fetch(`/api/public/posts?_t=${ts}`, { cache: 'no-store' }),
        fetch(`/api/public/materials?_t=${ts}`, { cache: 'no-store' }),
      ]);
      if (!postsRes.ok || !matsRes.ok) {
        throw new Error('Unable to load clinical insights and tools');
      }
      const [postsData, matsData] = await Promise.all([postsRes.json(), matsRes.json()]);
      setPosts(Array.isArray(postsData) ? postsData : []);
      setMaterials(Array.isArray(matsData) ? matsData : []);
    } catch (err: any) {
      console.error('Error fetching public content:', err);
      setContentError(err.message || 'Unable to load latest resources.');
    } finally {
      setLoadingContent(false);
    }
  };

  useEffect(() => {
    fetchPublicContent();
  }, []);

  // Derived dynamic practice details from backend config
  const practiceTitle = config.practiceName || 'YerasWEg Psychology Practice';
  const practitionerName = config.practitionerName || 'Dr. Hana Almaz';
  const practitionerCredentials = config.practitionerCredentials || 'Licensed Clinical Psychologist';
  const sessionDurationMin = config.durationsOffered?.[0] || 60;
  const hourlyRateEtb = config.hourlyRateEtb || 1200;
  const depositFeeEtb = config.feeEtb ?? Math.round(hourlyRateEtb * ((config.schedulingFeePercent || 25) / 100));
  const locationText = config.locationText || 'Bulgaria area, near the African Union, Addis Ababa';
  const mapsUrl = config.googleMapsUrl || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(locationText)}`;
  const workingHoursGroups = formatWorkingHoursSummary(config.workingHours, config.shiftStart || '09:00', config.shiftEnd || '17:00');
  const paymentProviderLabels = (() => {
    const map: Record<string, string> = {
      telebirr: 'Telebirr',
      cbe: 'CBE Birr',
      cbebirr: 'CBE Birr',
      dashen: 'Dashen Bank',
      abyssinia: 'Bank of Abyssinia',
    };
    const activeProviders = (config.paymentAccounts || [])
      .filter(a => a.active !== false)
      .map(a => map[a.provider.toLowerCase()] || a.provider);
    const unique = Array.from(new Set(activeProviders));
    return unique.length > 0 ? unique.join(' or ') : 'Telebirr or CBE Birr';
  })();
  const brandInitials = practiceTitle && !practiceTitle.trim().toLowerCase().startsWith('yerasweg')
    ? practiceTitle.trim().slice(0, 2).toUpperCase()
    : 'YW';

  // Filter posters
  const filteredPosters = (config.trainingPosters || []).filter(
    p => p.category === activePosterTab
  );

  // Filter posts
  const postCategories = ['All', ...Array.from(new Set(posts.map(p => p.category).filter(Boolean)))];
  const filteredPosts = activePostCategory === 'All'
    ? posts
    : posts.filter(p => p.category === activePostCategory);

  // Filter materials
  const materialCategories = ['All', ...Array.from(new Set(materials.map(m => m.category).filter(Boolean)))];
  const filteredMaterials = activeMaterialCategory === 'All'
    ? materials
    : materials.filter(m => m.category === activeMaterialCategory);

  const handleDownloadMaterial = async (mat: MaterialItem) => {
    setDownloadingId(mat.id);
    try {
      const res = await fetch(`/api/public/materials/${mat.id}/download`, { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        setMaterials(prev => prev.map(m => m.id === mat.id ? { ...m, downloadCount: data.downloadCount } : m));
      }
    } catch (err) {
      console.error('Download tracking failed:', err);
    } finally {
      setDownloadingId(null);
      const link = document.createElement('a');
      link.href = encodeURI(mat.fileUrl);
      link.download = mat.fileName || `${mat.title.replace(/\s+/g, '_')}.${mat.fileType || 'pdf'}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  const renderArticleContent = (text: string) => {
    if (!text) return null;
    const lines = text.split('\n');
    const elements: React.ReactNode[] = [];
    let listItems: string[] = [];

    const flushList = () => {
      if (listItems.length > 0) {
        elements.push(
          <ul key={`ul-${elements.length}`} className="article-reader-list">
            {listItems.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        );
        listItems = [];
      }
    };

    lines.forEach((line, idx) => {
      const trimmed = line.trim();
      if (!trimmed) {
        flushList();
        return;
      }
      if (trimmed.startsWith('## ')) {
        flushList();
        elements.push(<h3 key={`h3-${idx}`} className="article-reader-subheading">{trimmed.replace(/^##\s+/, '')}</h3>);
      } else if (trimmed.startsWith('### ')) {
        flushList();
        elements.push(<h4 key={`h4-${idx}`} className="article-reader-subheading-sm">{trimmed.replace(/^###\s+/, '')}</h4>);
      } else if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
        listItems.push(trimmed.replace(/^[-*]\s+/, ''));
      } else if (trimmed.startsWith('> ')) {
        flushList();
        elements.push(
          <blockquote key={`bq-${idx}`} className="article-reader-quote">
            {trimmed.replace(/^>\s+/, '')}
          </blockquote>
        );
      } else {
        flushList();
        elements.push(<p key={`p-${idx}`} className="article-reader-para">{trimmed}</p>);
      }
    });
    flushList();
    return elements;
  };

  // Keyboard navigation for escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (selectedPosterRef.current) {
        if (e.key === 'Escape') closePosterModal();
        return;
      }

      if (selectedPostRef.current) {
        if (e.key === 'Escape') closePostModal();
        return;
      }

      if (e.key === 'Escape' && mobileMenuOpen) {
        setMobileMenuOpen(false);
        return;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  return (
    <div className="landing-viewport-wrap" data-theme={theme}>
      {/* 1. TOP NAVIGATION BAR */}
      <header className="landing-navbar" role="banner">
        <button
          type="button"
          className="nav-brand"
          onClick={() => navigateTo('sanctuary')}
          title={`${practiceTitle} - Sanctuary Home`}
          aria-label="Return to Sanctuary home"
        >
          {config.iconUrl ? (
            <img
              src={config.iconUrl.startsWith('/') ? config.iconUrl : `/${config.iconUrl}`}
              alt={practiceTitle}
              className="brand-emblem brand-emblem-img"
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
            <span className="brand-name">{practiceTitle}</span>
            <span className="brand-sub">Clinical Psychology · Addis Ababa</span>
          </div>
        </button>

        {/* Desktop navigation page links: exactly 4 purposeful pages */}
        <nav className="nav-center-links" aria-label="Main Navigation">
          <button
            type="button"
            className={`nav-link-btn ${activePage === 'sanctuary' ? 'active' : ''}`}
            onClick={() => navigateTo('sanctuary')}
            aria-current={activePage === 'sanctuary' ? 'page' : undefined}
          >
            <Compass className="w-4 h-4" />
            <span>Sanctuary</span>
          </button>

          <button
            type="button"
            className={`nav-link-btn ${activePage === 'workshops' ? 'active' : ''}`}
            onClick={() => navigateTo('workshops')}
            aria-current={activePage === 'workshops' ? 'page' : undefined}
          >
            <BookOpen className="w-4 h-4" />
            <span>Workshops</span>
          </button>

          <button
            type="button"
            className={`nav-link-btn ${activePage === 'articles' ? 'active' : ''}`}
            onClick={() => navigateTo('articles')}
            aria-current={activePage === 'articles' ? 'page' : undefined}
          >
            <FileText className="w-4 h-4" />
            <span>Articles</span>
          </button>

          <button
            type="button"
            className={`nav-link-btn ${activePage === 'resources' ? 'active' : ''}`}
            onClick={() => navigateTo('resources')}
            aria-current={activePage === 'resources' ? 'page' : undefined}
          >
            <FileDown className="w-4 h-4" />
            <span>Clinical Tools</span>
          </button>
        </nav>

        {/* Desktop right cluster: Install, Theme, Primary CTA */}
        <div className="nav-right-cluster nav-desktop-cluster">
          {canInstall && (
            <button
              type="button"
              className="nav-install-btn"
              onClick={async () => {
                const res = await promptInstall();
                if (res === 'ios') {
                  setShowIosTip(true);
                  setTimeout(() => setShowIosTip(false), 8000);
                }
              }}
              title={`Install ${practiceTitle} to your home screen or desktop`}
              aria-label="Install App"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Install</span>
            </button>
          )}

          {onToggleTheme && (
            <button
              type="button"
              className="theme-toggle-btn"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          )}

          <button type="button" className="nav-cta-btn" onClick={onBook}>
            Book an Appointment
          </button>
        </div>

        {/* Mobile cluster: exactly 3 balanced touch targets (Theme + Book + Menu) */}
        <div className="nav-right-cluster nav-mobile-cluster">
          {onToggleTheme && (
            <button
              type="button"
              className="theme-toggle-btn mobile-theme-btn"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          )}

          <button type="button" className="nav-cta-btn mobile-cta-btn" onClick={onBook}>
            Book
          </button>

          <button
            type="button"
            className="mobile-menu-toggle-btn"
            onClick={() => setMobileMenuOpen(prev => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {/* MOBILE NAVIGATION DRAWER & BACKDROP */}
      {mobileMenuOpen && (
        <div 
          className="mobile-nav-backdrop"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}
      <div
        className={`mobile-nav-drawer ${mobileMenuOpen ? 'open' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-hidden={!mobileMenuOpen}
        aria-label="Navigation Menu"
        style={{ visibility: mobileMenuOpen ? 'visible' : 'hidden' }}
      >
        <div className="mobile-drawer-header">
          <div className="mobile-drawer-brand">
            <span className="drawer-brand-name">{practiceTitle}</span>
            <span className="drawer-brand-sub">Clinical Psychology · Addis Ababa</span>
          </div>
          <button
            type="button"
            className="mobile-drawer-close-btn"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mobile-drawer-body">
          <nav className="mobile-drawer-nav" aria-label="Page navigation">
            <span className="drawer-section-heading">Pages</span>
            
            <button
              type="button"
              className={`drawer-nav-item ${activePage === 'sanctuary' ? 'active' : ''}`}
              onClick={() => {
                navigateTo('sanctuary');
                setMobileMenuOpen(false);
              }}
            >
              <Compass className="w-4 h-4 text-emerald" />
              <span className="drawer-item-label">Sanctuary & Practice</span>
            </button>

            <button
              type="button"
              className={`drawer-nav-item ${activePage === 'workshops' ? 'active' : ''}`}
              onClick={() => {
                navigateTo('workshops');
                setMobileMenuOpen(false);
              }}
            >
              <BookOpen className="w-4 h-4 text-emerald" />
              <span className="drawer-item-label">Workshops & Masterclasses</span>
            </button>

            <button
              type="button"
              className={`drawer-nav-item ${activePage === 'articles' ? 'active' : ''}`}
              onClick={() => {
                navigateTo('articles');
                setMobileMenuOpen(false);
              }}
            >
              <FileText className="w-4 h-4 text-emerald" />
              <span className="drawer-item-label">Articles & Insights</span>
            </button>

            <button
              type="button"
              className={`drawer-nav-item ${activePage === 'resources' ? 'active' : ''}`}
              onClick={() => {
                navigateTo('resources');
                setMobileMenuOpen(false);
              }}
            >
              <FileDown className="w-4 h-4 text-emerald" />
              <span className="drawer-item-label">Clinical Tools & Downloads</span>
            </button>
          </nav>

          <div className="mobile-drawer-quick-actions">
            {canInstall && (
              <button
                type="button"
                className="drawer-action-btn install-btn"
                onClick={async () => {
                  setMobileMenuOpen(false);
                  const res = await promptInstall();
                  if (res === 'ios') {
                    setShowIosTip(true);
                    setTimeout(() => setShowIosTip(false), 8000);
                  }
                }}
              >
                <Download className="w-4 h-4 text-emerald" />
                <span>Install Mobile App</span>
              </button>
            )}

            <button
              type="button"
              className="btn-primary-action drawer-book-btn"
              onClick={() => {
                setMobileMenuOpen(false);
                onBook();
              }}
            >
              <Calendar className="w-4 h-4 mr-2" />
              <span>Book In-Person Consultation</span>
            </button>
          </div>

          <div className="mobile-drawer-footer">
            <p className="drawer-location-tag">
              <MapPin className="w-3.5 h-3.5 inline mr-1 text-emerald" />
              {config.locationText || 'Bulgaria area, Addis Ababa'}
            </p>
          </div>
        </div>
      </div>

      {/* 2. DEDICATED PAGE VIEWS WITH NATURAL FLUID SCROLLING */}
      <main className="public-page-viewport">

        {/* ================= PAGE 1: SANCTUARY & PRACTICE (HOME) ================= */}
        {activePage === 'sanctuary' && (
          <div className="page-view sanctuary-page-view">
            {/* HERO SECTION: SPLIT SANCTUARY + PRACTITIONER PRESENCE */}
            <section className="sanctuary-hero-section">
              <div className="sanctuary-container">
                <div className="hero-split-grid">
                  <div className="hero-main-col">
                    <h1 className="hero-headline">
                      A Quiet Sanctuary for Mind and Meaning in Addis Ababa
                    </h1>

                    <p className="hero-bio">
                      {config.bio ||
                        `${practitionerName} provides compassionate, evidence-based psychological care and psychoeducation in Addis Ababa. Grounded in confidential dignity and free of social stigma.`}
                    </p>

                    <div className="hero-action-row">
                      <button type="button" className="btn-primary-action large" onClick={onBook}>
                        <Calendar className="w-5 h-5 mr-2" />
                        <span>Book an In-Person Consultation</span>
                      </button>

                      <button
                        type="button"
                        className="btn-secondary-action"
                        onClick={() => navigateTo('workshops')}
                      >
                        <BookOpen className="w-4 h-4 mr-2" />
                        <span>Explore Workshops</span>
                      </button>
                    </div>

                    <ul className="hero-trust-list">
                      <li>
                        <Clock className="w-4 h-4 text-emerald" aria-hidden="true" />
                        <span>{sessionDurationMin}-Min In-Person Sessions</span>
                      </li>
                      <li>
                        <Shield className="w-4 h-4 text-emerald" aria-hidden="true" />
                        <span>ETB {hourlyRateEtb.toLocaleString()} / Session · ETB {depositFeeEtb.toLocaleString()} Deposit</span>
                      </li>
                      <li>
                        <MapPin className="w-4 h-4 text-emerald" aria-hidden="true" />
                        <span>{locationText}</span>
                      </li>
                      <li>
                        <CheckCircle2 className="w-4 h-4 text-emerald" aria-hidden="true" />
                        <span>Grounded in science · <span>በሳይንስና በባህል የተደገፈ</span></span>
                      </li>
                    </ul>
                  </div>

                  <aside className="hero-practitioner-panel" aria-label="Lead practitioner and practice voice">
                    {config.practitionerImageUrl && (
                      <div className="hero-practitioner-photo-wrap">
                        <img
                          src={config.practitionerImageUrl.startsWith('/') ? config.practitionerImageUrl : `/${config.practitionerImageUrl}`}
                          alt={`${practitionerName} — ${practitionerCredentials}`}
                          className="hero-practitioner-photo"
                        />
                      </div>
                    )}
                    <div className="hero-quote-card">
                      <div className="quote-mark-icon" aria-hidden="true">
                        <Quote className="w-7 h-7 text-emerald" />
                      </div>
                      <blockquote className="hero-quote-text">
                        “{config.quote || 'Healing begins when we find a space to speak without fear of judgment.'}”
                      </blockquote>
                      <div className="hero-practitioner-meta">
                        <strong>{practitionerName}</strong>
                        <span>
                          {config.quoteAuthor && !config.quoteAuthor.toLowerCase().startsWith(practitionerName.toLowerCase())
                            ? config.quoteAuthor
                            : practitionerCredentials}
                        </span>
                      </div>
                    </div>
                  </aside>
                </div>
              </div>
            </section>

            {/* WHAT BRINGS YOU HERE? — EMPATHETIC ENTRY POINTS */}
            <section className="sanctuary-concerns-section" aria-labelledby="h-concerns">
              <div className="sanctuary-container">
                <div className="section-header-centered">
                  <h2 id="h-concerns" className="section-title">What Brings You Here?</h2>
                  <p className="section-desc">
                    Whether you are carrying persistent worry, exhaustion, or a difficult life transition, you do not have to navigate it alone.
                  </p>
                </div>

                <div className="concerns-grid">
                  <button type="button" className="concern-card" onClick={onBook}>
                    <h3>Anxiety & Overwhelm</h3>
                    <p>Constant worry, racing thoughts, physical tension, or trouble sleeping through the night.</p>
                    <span className="concern-action-link">Book consultation <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" /></span>
                  </button>

                  <button type="button" className="concern-card" onClick={onBook}>
                    <h3>Burnout & Work Stress</h3>
                    <p>Emotional depletion, career pressure, and difficulty setting healthy boundaries in daily life.</p>
                    <span className="concern-action-link">Book consultation <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" /></span>
                  </button>

                  <button type="button" className="concern-card" onClick={() => navigateTo('articles')}>
                    <h3>Relationships & Family</h3>
                    <p>Communication patterns, trust, family expectations, and emotional closeness with loved ones.</p>
                    <span className="concern-action-link">Explore articles <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" /></span>
                  </button>

                  <button type="button" className="concern-card" onClick={() => navigateTo('resources')}>
                    <h3>Grief & Life Transitions</h3>
                    <p>Processing loss, relocation, or major personal changes at your own unhurried pace.</p>
                    <span className="concern-action-link">Clinical tools <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" /></span>
                  </button>
                </div>
              </div>
            </section>

            {/* ETHOS SECTION: THE AMHARIC TRADITION OF "ወግ" */}
            <section className="sanctuary-ethos-section">
              <div className="sanctuary-container">
                <div className="ethos-section-inner">
                  <div className="ethos-header">
                    <h2 className="section-title">The Amharic Tradition of “ወግ” (Weg)</h2>
                    <p className="section-desc">
                      In Ethiopian culture, <em>ወግ</em> represents an intimate, unhurried, heart-to-heart dialogue. 
                      At {practiceTitle}, therapy is not a clinical interrogation or cold diagnostic label; it is a grounded 
                      space where you are met with warmth, attentiveness, and cultural respect.
                    </p>
                  </div>

                  <div className="ethos-pillars-grid">
                    <div className="ethos-pillar-card">
                      <div className="pillar-card-header">
                        <CheckCircle2 className="w-5 h-5 text-emerald" aria-hidden="true" />
                        <h3>Confidential Reflection</h3>
                      </div>
                      <p>
                        A protected space where you can share thoughts and fears that you cannot express elsewhere, 
                        free from family pressure or social gossip.
                      </p>
                    </div>

                    <div className="ethos-pillar-card">
                      <div className="pillar-card-header">
                        <HeartHandshake className="w-5 h-5 text-emerald" aria-hidden="true" />
                        <h3>Integrative CBT & Mindfulness</h3>
                      </div>
                      <p>
                        Evidence-based cognitive, somatic, and relational approaches tailored to modern Addis Ababa life, 
                        addressing burnout, anxiety, and grief.
                      </p>
                    </div>

                    <div className="ethos-pillar-card">
                      <div className="pillar-card-header">
                        <Clock className="w-5 h-5 text-emerald" aria-hidden="true" />
                        <h3>Unhurried In-Person Care</h3>
                      </div>
                      <p>
                        Strict {sessionDurationMin}-minute therapeutic pacing. We never rush appointments or double-book your confidential time.
                      </p>
                    </div>
                  </div>

                  <div className="ethos-bottom-cta">
                    <button type="button" className="btn-primary-action" onClick={onBook}>
                      Reserve Consultation with {practitionerName}
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* HOW BOOKING WORKS — 3 CLEAR STEPS */}
            <section className="sanctuary-steps-section" aria-labelledby="h-how-works">
              <div className="sanctuary-container">
                <div className="section-header-centered">
                  <h2 id="h-how-works" className="section-title">From First Step to First Session</h2>
                  <p className="section-desc">
                    Simple, private scheduling in Ethiopian sunrise time or GMT+3 with transparent local payment.
                  </p>
                </div>

                <ol className="how-steps-grid">
                  <li className="how-step-card">
                    <span className="how-step-num">1</span>
                    <h3>Choose Your Time</h3>
                    <p>View live open {sessionDurationMin}-minute slots in Ethiopian local time or GMT+3 and pick what fits your schedule.</p>
                  </li>
                  <li className="how-step-card">
                    <span className="how-step-num">2</span>
                    <h3>Confirm Scheduling Deposit</h3>
                    <p>Send the ETB {depositFeeEtb.toLocaleString()} deposit via {paymentProviderLabels} and enter your transaction reference or slip.</p>
                  </li>
                  <li className="how-step-card">
                    <span className="how-step-num">3</span>
                    <h3>Meet In Person</h3>
                    <p>Arrive at {locationText} for a calm, confidential {sessionDurationMin}-minute session with {practitionerName}.</p>
                  </li>
                </ol>
              </div>
            </section>

            {/* SANCTUARY PHYSICAL LOCATION & PRACTICE STANDARDS */}
            <section className="sanctuary-care-section">
              <div className="sanctuary-container">
                <div className="section-header-centered">
                  <h2 className="section-title">Our Physical Sanctuary in Addis Ababa</h2>
                  <p className="section-desc">
                    Thoughtfully designed consultations in a discreet, calming clinical environment.
                  </p>
                </div>

                <div className="sanctuary-trio-grid">
                  <div className="sanctuary-feature-card">
                    <div className="feature-card-header">
                      <Clock className="w-5 h-5 text-emerald feature-inline-icon" aria-hidden="true" />
                      <h3>Operating Hours</h3>
                    </div>
                    <div className="dynamic-hours-list">
                      {workingHoursGroups.map((g, idx) => (
                        <p key={idx} className="hours-row-line">
                          <strong>{g.daysLabel}:</strong> {g.gregorianRange}
                          <br />
                          <em>({g.ethiopianRange} የኢትዮጵያ ሰዓት)</em>
                        </p>
                      ))}
                    </div>
                  </div>

                  <div className="sanctuary-feature-card">
                    <div className="feature-card-header">
                      <MapPin className="w-5 h-5 text-emerald feature-inline-icon" aria-hidden="true" />
                      <h3>Sanctuary Location</h3>
                    </div>
                    <p>
                      {locationText}
                    </p>
                    <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="feature-map-link">
                      <span>Open in Google Maps</span>
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  </div>

                  <div className="sanctuary-feature-card">
                    <div className="feature-card-header">
                      <Shield className="w-5 h-5 text-emerald feature-inline-icon" aria-hidden="true" />
                      <h3>Ethical Confidentiality</h3>
                    </div>
                    <p>
                      Our booking system never records reasons for visits or clinical notes. Your time with {practitionerName} is protected by strict clinical confidentiality.
                    </p>
                  </div>
                </div>

                {/* Pricing & Booking Banner */}
                <div className="sanctuary-pricing-strip">
                  <div className="pricing-info">
                    <span className="pricing-tag">Transparent Practice Fees</span>
                    <h3>Ready to begin your journey?</h3>
                    <p>
                      Each {sessionDurationMin}-min session is ETB {hourlyRateEtb.toLocaleString()}. The initial scheduling deposit is ETB {depositFeeEtb.toLocaleString()} via {paymentProviderLabels} (credited towards your session).
                    </p>
                  </div>
                  <button type="button" className="btn-primary-action" onClick={onBook}>
                    Select Consultation Slot
                  </button>
                </div>
              </div>
            </section>

            {/* QUESTIONS PEOPLE ASK — DYNAMIC FAQ */}
            <section className="sanctuary-faq-section" aria-labelledby="h-faq">
              <div className="sanctuary-container">
                <div className="faq-split-layout">
                  <div className="faq-intro-col">
                    <h2 id="h-faq" className="section-title">Questions People Ask</h2>
                    <p className="section-desc">
                      Clear answers about confidentiality, Ethiopian scheduling times, fees, and what to expect before your first visit.
                    </p>
                    <button type="button" className="btn-secondary-action" onClick={() => navigateTo('resources')}>
                      <FileDown className="w-4 h-4 mr-2" />
                      <span>Browse Clinical Tools</span>
                    </button>
                  </div>

                  <div className="faq-accordion-list">
                    <details className="faq-item">
                      <summary>Is my booking and therapy session strictly confidential?</summary>
                      <div className="faq-answer">
                        <p>Yes. Our online booking form does not collect reasons for visits, symptoms, or clinical notes. Everything shared inside your in-person session with {practitionerName} remains strictly confidential.</p>
                      </div>
                    </details>

                    <details className="faq-item">
                      <summary>How do Ethiopian sunrise time and GMT+3 work during booking?</summary>
                      <div className="faq-answer">
                        <p>You can view every available appointment in Ethiopian local time (starting at sunrise, e.g., ጥዋት 3:00) or standard GMT+3 (9:00 AM), and every calendar slot shows both formats side-by-side to prevent confusion.</p>
                      </div>
                    </details>

                    <details className="faq-item">
                      <summary>How does the ETB {depositFeeEtb.toLocaleString()} scheduling deposit and rescheduling policy work?</summary>
                      <div className="faq-answer">
                        <p>Each {sessionDurationMin}-minute consultation is ETB {hourlyRateEtb.toLocaleString()}. An upfront ETB {depositFeeEtb.toLocaleString()} scheduling deposit via {paymentProviderLabels} reserves your slot and is credited toward your session. {config.cancellationPolicyText || `Appointments can be adjusted up to ${config.rescheduleLeadTimeDays ?? 7} days before your session.`}</p>
                      </div>
                    </details>

                    <details className="faq-item">
                      <summary>Where is the practice located and what are the hours?</summary>
                      <div className="faq-answer">
                        <p>Sessions take place in person at {locationText}. Current hours: {workingHoursGroups.map(g => `${g.daysLabel} ${g.gregorianRange}`).join('; ')}.</p>
                      </div>
                    </details>
                  </div>
                </div>
              </div>
            </section>

            {/* READY TO TALK — DEEP FOREST CTA BAND */}
            <section className="sanctuary-ready-section">
              <div className="sanctuary-container">
                <div className="cta-banner-strip">
                  <div className="banner-content">
                    <h3>Ready to begin a thoughtful conversation?</h3>
                    <p>Reserve a private {sessionDurationMin}-minute in-person session in Addis Ababa or explore our downloadable exercises.</p>
                  </div>
                  <div className="banner-cta-actions">
                    <button type="button" className="btn-banner-action" onClick={onBook}>
                      Book a Session
                    </button>
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* ================= PAGE 2: WORKSHOPS & MASTERCLASSES ================= */}
        {activePage === 'workshops' && (
          <div className="page-view workshops-page-view">
            <div className="sanctuary-container">
              <header className="page-header">
                <h1 className="page-title">Community Psychoeducation & Masterclasses</h1>
                <p className="page-subtitle">
                  Interactive clinical masterclasses and community seminars designed to strengthen emotional resilience, 
                  boundary setting, and relational communication across Addis Ababa.
                </p>

                {/* Poster Category Tabs */}
                <div className="poster-tabs-row">
                  <button
                    type="button"
                    className={`poster-tab-btn ${activePosterTab === 'latest' ? 'active' : ''}`}
                    onClick={() => setActivePosterTab('latest')}
                  >
                    Latest Announcements (
                    {config.trainingPosters?.filter(p => p.category === 'latest').length || 0})
                  </button>
                  <button
                    type="button"
                    className={`poster-tab-btn ${activePosterTab === 'previous' ? 'active' : ''}`}
                    onClick={() => setActivePosterTab('previous')}
                  >
                    Previous Workshops (
                    {config.trainingPosters?.filter(p => p.category === 'previous').length || 0})
                  </button>
                </div>
              </header>

              {/* Posters Grid */}
              <div className="posters-grid">
                {filteredPosters.length === 0 ? (
                  <div className="posters-empty-card">
                    <BookOpen className="w-8 h-8 text-muted mb-2" />
                    <p>No {activePosterTab} training posters currently published.</p>
                    <span className="empty-subtext">Individual clinical sessions remain open for booking.</span>
                  </div>
                ) : (
                  filteredPosters.map((poster) => (
                    <article
                      key={poster.id}
                      className="poster-card-compact"
                      onClick={() => openPosterModal(poster)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openPosterModal(poster);
                        }
                      }}
                      role="button"
                      tabIndex={0}
                      aria-label={`View details for workshop: ${poster.title}`}
                    >
                      <div className="poster-thumb-wrap">
                        <img src={poster.imageUrl} alt={poster.title} loading="lazy" style={{ aspectRatio: '16/10' }} />
                        <span className={`poster-status-chip ${poster.category}`}>
                          {poster.category === 'latest' ? 'Upcoming' : 'Archive'}
                        </span>
                      </div>
                      <div className="poster-details">
                        <span className="poster-date-text">{poster.date}</span>
                        <h2 className="poster-title-text">{poster.title}</h2>
                        <p className="poster-excerpt-text">{poster.description}</p>
                        <button type="button" className="poster-view-link" tabIndex={-1} aria-hidden="true">
                          <Eye className="w-4 h-4" />
                          <span>View Details</span>
                        </button>
                      </div>
                    </article>
                  ))
                )}
              </div>

              {/* Individual Care CTA Strip */}
              <div className="page-bottom-cta-strip">
                <div>
                  <h3>Seeking Individualized Clinical Care?</h3>
                  <p>In addition to group masterclasses, {practitionerName} provides 1-on-1 private consultations at {locationText}.</p>
                </div>
                <button type="button" className="btn-primary-action" onClick={onBook}>
                  Schedule 1-on-1 Consultation
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ================= PAGE 3: CLINICAL INSIGHTS & ARTICLES ================= */}
        {activePage === 'articles' && (
          <div className="page-view articles-page-view">
            <div className="sanctuary-container">
              <header className="page-header">
                <h1 className="page-title">Articles, Reflections & Mental Health Insights</h1>
                <p className="page-subtitle">
                  Compassionate, evidence-informed guidance on anxiety, somatic regulation, emotional balance, 
                  and personal boundaries authored by {practitionerName}.
                </p>

                {/* Category Filter Pills */}
                {postCategories.length > 1 && (
                  <div className="category-pills-row">
                    {postCategories.map(cat => (
                      <button
                        key={cat}
                        type="button"
                        className={`cat-pill-btn ${activePostCategory === cat ? 'active' : ''}`}
                        onClick={() => setActivePostCategory(cat)}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                )}
              </header>

              {/* Articles Grid */}
              <div className="articles-grid">
                {loadingContent ? (
                  <div className="articles-empty-card">
                    <p>Loading articles...</p>
                  </div>
                ) : contentError ? (
                  <div className="articles-empty-card">
                    <p>{contentError}</p>
                    <button type="button" className="btn-secondary-action" onClick={fetchPublicContent} style={{ marginTop: '0.75rem' }}>
                      Try Again
                    </button>
                  </div>
                ) : filteredPosts.length === 0 ? (
                  <div className="articles-empty-card">
                    <BookOpen className="w-8 h-8 text-muted mb-2" />
                    <p>No articles found under "{activePostCategory}".</p>
                    <span className="empty-subtext">Check back soon as {practitionerName} frequently shares clinical notes and reflections.</span>
                  </div>
                ) : (
                  filteredPosts.map(post => (
                    <article
                      key={post.id}
                      className="article-card-interactive"
                      onClick={() => openPostModal(post)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openPostModal(post);
                        }
                      }}
                      role="button"
                      tabIndex={0}
                      aria-label={`Read article: ${post.title}`}
                    >
                      <div className="article-card-header">
                        <span className="article-card-category">{post.category}</span>
                        <span className="article-card-readtime">
                          <Clock className="w-3.5 h-3.5" />
                          <span>{post.readTimeMin || 5} min read</span>
                        </span>
                      </div>

                      <h2 className="article-card-title">{post.title}</h2>
                      <p className="article-card-excerpt">{post.excerpt}</p>

                      <div className="article-card-footer">
                        <div className="article-author-info">
                          <span className="author-avatar-dot" />
                          <span className="author-name-text">{post.authorName || 'Dr. Hana Almaz'}</span>
                        </div>
                        <button type="button" className="article-read-btn" tabIndex={-1} aria-hidden="true">
                          <span>Read Article</span>
                          <ChevronDown className="w-3.5 h-3.5 -rotate-90" />
                        </button>
                      </div>
                    </article>
                  ))
                )}
              </div>

              {/* Discussion CTA */}
              <div className="page-bottom-cta-strip">
                <div>
                  <h3>Have Questions or Facing Similar Challenges?</h3>
                  <p>Book a confidential session to explore these insights within your own personal life context.</p>
                </div>
                <button type="button" className="btn-primary-action" onClick={onBook}>
                  Discuss with {practitionerName}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ================= PAGE 4: CLINICAL TOOLS & DOWNLOADS ================= */}
        {activePage === 'resources' && (
          <div className="page-view resources-page-view">
            <div className="sanctuary-container">
              <header className="page-header">
                <h1 className="page-title">Clinical Tools, Worksheets & Protocols</h1>
                <p className="page-subtitle">
                  Complimentary psychoeducational exercises, somatic grounding protocols, and CBT thought records 
                  freely downloadable to reinforce therapeutic progress and personal growth.
                </p>

                {/* Category Filter Tabs */}
                {materialCategories.length > 1 && (
                  <div className="category-pills-row">
                    {materialCategories.map(cat => (
                      <button
                        key={cat}
                        type="button"
                        className={`cat-pill-btn ${activeMaterialCategory === cat ? 'active' : ''}`}
                        onClick={() => setActiveMaterialCategory(cat)}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                )}
              </header>

              {/* Materials Grid */}
              <div className="materials-grid">
                {loadingContent ? (
                  <div className="materials-empty-card">
                    <p>Loading clinical tools...</p>
                  </div>
                ) : contentError ? (
                  <div className="materials-empty-card">
                    <p>{contentError}</p>
                    <button type="button" className="btn-secondary-action" onClick={fetchPublicContent} style={{ marginTop: '0.75rem' }}>
                      Try Again
                    </button>
                  </div>
                ) : filteredMaterials.length === 0 ? (
                  <div className="materials-empty-card">
                    <FileText className="w-8 h-8 text-muted mb-2" />
                    <p>No materials currently available under "{activeMaterialCategory}".</p>
                    <span className="empty-subtext">Clinical resources are updated dynamically from the practice CMS.</span>
                  </div>
                ) : (
                  filteredMaterials.map(mat => (
                    <div key={mat.id} className="material-card-interactive">
                      <div className="material-card-top">
                        <div className="material-type-icon">
                          <FileDown className="w-5 h-5 text-emerald" />
                        </div>
                        <div className="material-meta-tag">
                          <span className="material-category-badge">{mat.category}</span>
                          <span className="material-size-badge">{formatFileSize(mat.fileSize)}</span>
                        </div>
                      </div>

                      <h2 className="material-card-title">{mat.title}</h2>
                      <p className="material-card-desc">{mat.description}</p>

                      <div className="material-card-actions">
                        <div className="material-stats">
                          <Download className="w-3.5 h-3.5 text-muted" />
                          <span>{mat.downloadCount || 0} downloads</span>
                        </div>
                        <button
                          type="button"
                          className="btn-material-download"
                          onClick={() => handleDownloadMaterial(mat)}
                          disabled={downloadingId === mat.id}
                        >
                          <Download className="w-4 h-4 mr-1.5" />
                          <span>{downloadingId === mat.id ? 'Downloading...' : `Download ${(mat.fileType || 'PDF').toUpperCase()}`}</span>
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Bottom Support CTA */}
              <div className="page-bottom-cta-strip">
                <div>
                  <h3>Need Guided Clinical Support with These Exercises?</h3>
                  <p>Our 1-on-1 sessions walk you through these protocols step-by-step to achieve deep emotional stabilization.</p>
                </div>
                <button type="button" className="btn-primary-action" onClick={onBook}>
                  Book Consultation
                </button>
              </div>
            </div>
          </div>
        )}

        {/* SHARED FOOTER ACROSS ALL PUBLIC PAGES */}
        <footer className="public-sanctuary-footer">
          <div className="sanctuary-container">
            <div className="footer-top-grid footer-four-col">
              <div className="footer-brand-col">
                <div className="footer-brand-title">
                  <span className="footer-logo-box">{brandInitials}</span>
                  <strong>{practiceTitle}</strong>
                </div>
                <p className="footer-tagline">
                  {config.bio || 'Compassionate, confidential clinical psychology practice and psychoeducation in Addis Ababa, Ethiopia.'}
                </p>
                <p className="footer-location">
                  <MapPin className="w-4 h-4 text-emerald" aria-hidden="true" />
                  <span>{locationText}</span>
                </p>
                <p className="footer-map-row">
                  <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="footer-map-link">
                    Open in Google Maps <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                </p>
                {(config.contactPhone || config.contactEmail) && (
                  <p className="footer-contact-row">
                    {config.contactPhone && <a href={`tel:${config.contactPhone}`}>{config.contactPhone}</a>}
                    {config.contactPhone && config.contactEmail && ' · '}
                    {config.contactEmail && <a href={`mailto:${config.contactEmail}`}>{config.contactEmail}</a>}
                  </p>
                )}
              </div>

              <div className="footer-hours-col">
                <span className="footer-col-heading">Hours</span>
                <ul className="footer-hours-list">
                  {workingHoursGroups.map((g, idx) => (
                    <li key={idx}>
                      <strong>{g.daysLabel}:</strong> {g.gregorianRange}
                      <span className="footer-hours-eth">({g.ethiopianRange})</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="footer-links-col">
                <span className="footer-col-heading">Sanctuary Pages</span>
                <ul className="footer-links-list">
                  <li>
                    <button type="button" onClick={() => navigateTo('sanctuary')}>Sanctuary & Practice</button>
                  </li>
                  <li>
                    <button type="button" onClick={() => navigateTo('workshops')}>Workshops & Masterclasses</button>
                  </li>
                  <li>
                    <button type="button" onClick={() => navigateTo('articles')}>Articles & Insights</button>
                  </li>
                  <li>
                    <button type="button" onClick={() => navigateTo('resources')}>Clinical Tools & Downloads</button>
                  </li>
                  <li>
                    <button type="button" onClick={onBook} className="footer-book-link">Book an Appointment</button>
                  </li>
                </ul>
              </div>

              <div className="footer-access-col">
                <span className="footer-col-heading">Practice Care</span>
                <ul className="footer-links-list">
                  <li>
                    <button type="button" onClick={onBook} className="footer-book-link">
                      Schedule Consultation
                    </button>
                  </li>
                  <li>
                    <a href="/client" className="footer-portal-link">
                      Client Portal
                    </a>
                  </li>
                  <li>
                    <a href="/admin/" className="footer-portal-link">
                      Practitioner Portal
                    </a>
                  </li>
                </ul>
              </div>
            </div>

            <div className="footer-bottom-bar">
              <p>
                &copy; {CURRENT_YEAR} {practiceTitle}. {practitionerCredentials} · Addis Ababa, Ethiopia.
              </p>
              <p className="footer-version-tag">
                v{appVersion.version} · Git #{appVersion.gitCommit}
              </p>
            </div>
          </div>
        </footer>

      </main>

      {/* 3. POSTER DETAIL MODAL OVERLAY */}
      {selectedPoster && (
        <div
          ref={posterModalRef}
          className="poster-modal-overlay"
          onClick={closePosterModal}
          onKeyDown={(e) => handleModalTrapKeyDown(e, posterModalRef, closePosterModal)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="poster-modal-title"
          tabIndex={-1}
        >
          <div className="poster-modal-card" onClick={e => e.stopPropagation()}>
            <button
              type="button"
              className="modal-close-btn"
              onClick={closePosterModal}
              aria-label="Close poster"
            >
              <X className="w-6 h-6" />
            </button>
            <div className="modal-img-wrap">
              <img src={selectedPoster.imageUrl} alt={selectedPoster.title} style={{ aspectRatio: '16/10' }} />
            </div>
            <div className="modal-content">
              <span className="modal-badge">{selectedPoster.category.toUpperCase()} · {selectedPoster.date}</span>
              <h2 id="poster-modal-title">{selectedPoster.title}</h2>
              <p>{selectedPoster.description}</p>
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn-primary-action"
                  onClick={() => {
                    closePosterModal();
                    onBook();
                  }}
                >
                  <Calendar className="w-4 h-4 mr-2" />
                  <span>Reserve Seat / Consultation</span>
                </button>
                <button
                  type="button"
                  className="btn-secondary-action"
                  onClick={closePosterModal}
                >
                  <span>Close Preview</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. ARTICLE READER MODAL OVERLAY */}
      {selectedPost && (
        <div
          ref={articleModalRef}
          className="article-modal-overlay"
          onClick={closePostModal}
          onKeyDown={(e) => handleModalTrapKeyDown(e, articleModalRef, closePostModal)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="article-modal-title"
          tabIndex={-1}
        >
          <div className="article-modal-card allow-internal-scroll" onClick={e => e.stopPropagation()}>
            <header className="article-modal-header">
              <div className="article-modal-meta">
                <span className="article-modal-category">{selectedPost.category}</span>
                <span className="article-modal-dot">·</span>
                <span className="article-modal-date">
                  {new Date(selectedPost.publishedAt).toLocaleDateString('en-US', {
                    month: 'long',
                    day: 'numeric',
                    year: 'numeric'
                  })}
                </span>
                <span className="article-modal-dot">·</span>
                <span className="article-modal-readtime">{selectedPost.readTimeMin || 5} min read</span>
              </div>
              <button
                type="button"
                className="article-modal-close-btn"
                onClick={closePostModal}
                aria-label="Close article"
              >
                <X className="w-5 h-5" />
              </button>
            </header>

            <h1 id="article-modal-title" className="article-modal-title">
              {selectedPost.title}
            </h1>

            <div className="article-modal-author">
              <div className="author-avatar-img">
                {selectedPost.authorName ? selectedPost.authorName.charAt(0) : 'H'}
              </div>
              <div>
                <strong>{selectedPost.authorName || 'Dr. Hana Almaz'}</strong>
                <span>Clinical Psychologist · Addis Ababa</span>
              </div>
            </div>

            {selectedPost.coverImageUrl && (
              <div className="article-modal-cover">
                <img src={selectedPost.coverImageUrl} alt={selectedPost.title} style={{ aspectRatio: '16/9' }} />
              </div>
            )}

            <div className="article-modal-body">
              {renderArticleContent(selectedPost.content || selectedPost.excerpt)}
            </div>

            <footer className="article-modal-footer">
              <div className="article-footer-cta">
                <h3>Reflecting on this article?</h3>
                <p>Private 1-on-1 therapeutic consultations with {practitionerName} are available at {locationText}.</p>
              </div>
              <div className="article-footer-actions">
                <button
                  type="button"
                  className="btn-primary-action"
                  onClick={() => {
                    closePostModal();
                    onBook();
                  }}
                >
                  <Calendar className="w-4 h-4 mr-2" />
                  <span>Book Consultation with {practitionerName}</span>
                </button>
                <button
                  type="button"
                  className="btn-secondary-action"
                  onClick={closePostModal}
                >
                  <span>Done Reading</span>
                </button>
              </div>
            </footer>
          </div>
        </div>
      )}

      {/* PWA iOS installation hint toast */}
      {showIosTip && (
        <div className="pwa-toast-ios" role="alert">
          <span>To install {practiceTitle} on iOS: tap Safari Share (⎋), then "Add to Home Screen" (⊞).</span>
          <button
            type="button"
            onClick={() => setShowIosTip(false)}
            style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer', padding: '10px', minWidth: '44px', minHeight: '44px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
            aria-label="Dismiss install notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
