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
  Compass,
  ArrowRight,
  ExternalLink
} from 'lucide-react';
import './LandingPage.css';
import { useAppVersion } from './utils/useAppVersion';
import { usePwaInstall } from './utils/usePwaInstall';
import { formatWorkingHoursSummary } from './utils/ethiopianTime';
import { deriveBrandInitials, formatProviderLabels, interpolateSiteTokens } from '../../src/utils/siteTokens';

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

export interface SiteContentConfig {
  city?: string;
  brandSubtitle?: string;
  pageTitleSuffix?: string;
  metaDescription?: string;
  heroHeadline?: string;
  heroBioFallback?: string;
  heroPrimaryCta?: string;
  heroSecondaryCta?: string;
  trustDurationText?: string;
  trustFeeText?: string;
  trustLine?: string;
  concernsHeading?: string;
  concernsSubtitle?: string;
  concernCards?: Array<{
    title: string;
    text: string;
    actionLabel: string;
    target: 'book' | 'workshops' | 'articles' | 'resources';
  }>;
  approachHeading?: string;
  approachBody?: string;
  approachPillars?: Array<{ title: string; text: string }>;
  approachCta?: string;
  howItWorksHeading?: string;
  howItWorksSubtitle?: string;
  howItWorksSteps?: Array<{ title: string; text: string }>;
  sanctuaryHeading?: string;
  sanctuarySubtitle?: string;
  hoursHeading?: string;
  locationHeading?: string;
  confidentialityHeading?: string;
  confidentialityText?: string;
  pricingTag?: string;
  pricingHeading?: string;
  pricingBody?: string;
  pricingCta?: string;
  faqHeading?: string;
  faqSubtitle?: string;
  faqItems?: Array<{ question: string; answer: string }>;
  readyBannerHeading?: string;
  readyBannerBody?: string;
  readyBannerCta?: string;
  workshopsHeading?: string;
  workshopsSubtitle?: string;
  workshopsCtaHeading?: string;
  workshopsCtaBody?: string;
  articlesHeading?: string;
  articlesSubtitle?: string;
  articlesCtaHeading?: string;
  articlesCtaBody?: string;
  resourcesHeading?: string;
  resourcesSubtitle?: string;
  resourcesCtaHeading?: string;
  resourcesCtaBody?: string;
  footerTagline?: string;
  bookingSlotSubtitle?: string;
  bookingPaymentSubtitle?: string;
  bookingPrivacyNote?: string;
  lateBookingNotice?: string;
  confirmationArriveNote?: string;
  confirmationLocationNote?: string;
  confirmationPrivacyNote?: string;
  portalLoginSubtitle?: string;
  portalSignupNotice?: string;
  portalPendingNotice?: string;
  portalRejectedNotice?: string;
  verifiedPortalNotice?: string;
}

export interface PracticeConfig {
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
  feesByDuration?: Record<number, number>;
  consentText?: string;
  lateNoticeHours?: number;
  hourlyRateEtb: number;
  schedulingFeePercent: number;
  feeEtb: number;
  paymentAccounts?: Array<{ id: string; provider: string; accountNumber: string; holderName: string; instructions?: string; active?: boolean }>;
  rescheduleLeadTimeDays?: number;
  cancellationPolicyText?: string;
  trainingPosters: Poster[];
  siteContent?: SiteContentConfig;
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

  useEffect(() => {
    selectedPosterRef.current = selectedPoster;
    selectedPostRef.current = selectedPost;
  }, [selectedPoster, selectedPost]);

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
        throw new Error('Unable to load content');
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

  const sc: SiteContentConfig = config.siteContent || {};
  const practiceTitle = (config.practiceName || '').trim();
  const practitionerName = (config.practitionerName || '').trim();
  const practitionerCredentials = (config.practitionerCredentials || '').trim();
  const sessionDurationMin = config.durationsOffered?.[0] ?? 60;
  const hourlyRateEtb = config.hourlyRateEtb ?? 0;
  const depositFeeEtb = config.feeEtb ?? 0;
  const locationText = (config.locationText || '').trim();
  const cityText = (sc.city || '').trim();
  const mapsUrl = config.googleMapsUrl || (locationText ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(locationText)}` : '');
  const workingHoursGroups = formatWorkingHoursSummary(config.workingHours, config.shiftStart || '09:00', config.shiftEnd || '17:00');
  const paymentProviderLabels = formatProviderLabels(config.paymentAccounts);
  const brandInitials = deriveBrandInitials(practiceTitle);

  const tokens = {
    practice: practiceTitle,
    practitioner: practitionerName,
    city: cityText,
    location: locationText,
    duration: sessionDurationMin,
    rate: hourlyRateEtb,
    fee: depositFeeEtb,
    providers: paymentProviderLabels,
  };
  const t = (tpl: string | undefined | null) => interpolateSiteTokens(tpl, tokens).trim();

  const brandSubtitle = t(sc.brandSubtitle);
  const heroHeadline = t(sc.heroHeadline);
  const heroBio = (config.bio || '').trim() || t(sc.heroBioFallback);
  const heroPrimaryCta = t(sc.heroPrimaryCta);
  const heroSecondaryCta = t(sc.heroSecondaryCta);
  const trustDurationText = t(sc.trustDurationText);
  const trustFeeText = t(sc.trustFeeText);
  const trustLine = t(sc.trustLine);
  const hasQuote = Boolean((config.quote || '').trim());
  const hasPractitionerMedia = Boolean((config.practitionerImageUrl || '').trim());
  const showPractitionerAside = hasQuote || hasPractitionerMedia;

  const concernCards = sc.concernCards || [];
  const concernsHeading = t(sc.concernsHeading);
  const concernsSubtitle = t(sc.concernsSubtitle);

  const approachHeading = t(sc.approachHeading);
  const approachBody = t(sc.approachBody);
  const approachPillars = sc.approachPillars || [];
  const approachCta = t(sc.approachCta);

  const howItWorksHeading = t(sc.howItWorksHeading);
  const howItWorksSubtitle = t(sc.howItWorksSubtitle);
  const howItWorksSteps = sc.howItWorksSteps || [];

  const sanctuaryHeading = t(sc.sanctuaryHeading);
  const sanctuarySubtitle = t(sc.sanctuarySubtitle);
  const hoursHeading = t(sc.hoursHeading);
  const locationHeading = t(sc.locationHeading);
  const confidentialityHeading = t(sc.confidentialityHeading);
  const confidentialityText = t(sc.confidentialityText);

  const pricingTag = t(sc.pricingTag);
  const pricingHeading = t(sc.pricingHeading);
  const pricingBody = t(sc.pricingBody);
  const pricingCta = t(sc.pricingCta);

  const faqHeading = t(sc.faqHeading);
  const faqSubtitle = t(sc.faqSubtitle);
  const faqItems = sc.faqItems || [];

  const readyBannerHeading = t(sc.readyBannerHeading);
  const readyBannerBody = t(sc.readyBannerBody);
  const readyBannerCta = t(sc.readyBannerCta);

  const footerTagline = t(sc.footerTagline) || (config.bio || '').trim();

  const filteredPosters = (config.trainingPosters || []).filter(
    p => p.category === activePosterTab
  );

  const postCategories = ['All', ...Array.from(new Set(posts.map(p => p.category).filter(Boolean)))];
  const filteredPosts = activePostCategory === 'All'
    ? posts
    : posts.filter(p => p.category === activePostCategory);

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
          title={practiceTitle || 'Home'}
          aria-label="Return to home"
        >
          {config.iconUrl ? (
            <img
              src={config.iconUrl.startsWith('/') ? config.iconUrl : `/${config.iconUrl}`}
              alt={practiceTitle || 'Practice logo'}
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
            {practiceTitle && <span className="brand-name">{practiceTitle}</span>}
            {brandSubtitle && <span className="brand-sub">{brandSubtitle}</span>}
          </div>
        </button>

        {/* Desktop navigation page links */}
        <nav className="nav-center-links" aria-label="Main Navigation">
          <button
            type="button"
            className={`nav-link-btn ${activePage === 'sanctuary' ? 'active' : ''}`}
            onClick={() => navigateTo('sanctuary')}
            aria-current={activePage === 'sanctuary' ? 'page' : undefined}
          >
            <Compass className="w-4 h-4" />
            <span>Home</span>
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
            <span>Resources</span>
          </button>
        </nav>

        {/* Desktop right cluster */}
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
              title={practiceTitle ? `Install ${practiceTitle}` : 'Install App'}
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
            {heroPrimaryCta || 'Book an Appointment'}
          </button>
        </div>

        {/* Mobile cluster */}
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
            {practiceTitle && <span className="drawer-brand-name">{practiceTitle}</span>}
            {brandSubtitle && <span className="drawer-brand-sub">{brandSubtitle}</span>}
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
              <span className="drawer-item-label">Home</span>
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
              <span className="drawer-item-label">Workshops</span>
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
              <span className="drawer-item-label">Articles</span>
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
              <span className="drawer-item-label">Resources</span>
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
              <span>{heroPrimaryCta || 'Book an Appointment'}</span>
            </button>
          </div>

          {locationText && (
            <div className="mobile-drawer-footer">
              <p className="drawer-location-tag">
                <MapPin className="w-3.5 h-3.5 inline mr-1 text-emerald" />
                {locationText}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* 2. DEDICATED PAGE VIEWS */}
      <main className="public-page-viewport">

        {/* ================= PAGE 1: HOME ================= */}
        {activePage === 'sanctuary' && (
          <div className="page-view sanctuary-page-view">
            {/* HERO SECTION */}
            <section className="sanctuary-hero-section">
              <div className="sanctuary-container">
                <div className={showPractitionerAside ? 'hero-split-grid' : 'hero-main-col'}>
                  <div className="hero-main-col">
                    {heroHeadline && (
                      <h1 className="hero-headline">{heroHeadline}</h1>
                    )}

                    {heroBio && (
                      <p className="hero-bio">{heroBio}</p>
                    )}

                    <div className="hero-action-row">
                      {heroPrimaryCta && (
                        <button type="button" className="btn-primary-action large" onClick={onBook}>
                          <Calendar className="w-5 h-5 mr-2" />
                          <span>{heroPrimaryCta}</span>
                        </button>
                      )}

                      {heroSecondaryCta && (
                        <button
                          type="button"
                          className="btn-secondary-action"
                          onClick={() => navigateTo('workshops')}
                        >
                          <BookOpen className="w-4 h-4 mr-2" />
                          <span>{heroSecondaryCta}</span>
                        </button>
                      )}
                    </div>

                    {(trustDurationText || (trustFeeText && (hourlyRateEtb > 0 || depositFeeEtb > 0)) || locationText || trustLine) && (
                      <ul className="hero-trust-list">
                        {trustDurationText && (
                          <li>
                            <Clock className="w-4 h-4 text-emerald" aria-hidden="true" />
                            <span>{trustDurationText}</span>
                          </li>
                        )}
                        {trustFeeText && (hourlyRateEtb > 0 || depositFeeEtb > 0) && (
                          <li>
                            <Shield className="w-4 h-4 text-emerald" aria-hidden="true" />
                            <span>{trustFeeText}</span>
                          </li>
                        )}
                        {locationText && (
                          <li>
                            <MapPin className="w-4 h-4 text-emerald" aria-hidden="true" />
                            <span>{locationText}</span>
                          </li>
                        )}
                        {trustLine && (
                          <li>
                            <CheckCircle2 className="w-4 h-4 text-emerald" aria-hidden="true" />
                            <span>{trustLine}</span>
                          </li>
                        )}
                      </ul>
                    )}
                  </div>

                  {showPractitionerAside && (
                    <aside className="hero-practitioner-panel" aria-label="Practitioner details">
                      {hasPractitionerMedia && (
                        <div className="hero-practitioner-photo-wrap">
                          <img
                            src={config.practitionerImageUrl!.startsWith('/') ? config.practitionerImageUrl! : `/${config.practitionerImageUrl}`}
                            alt={[practitionerName, practitionerCredentials].filter(Boolean).join(' — ') || practiceTitle}
                            className="hero-practitioner-photo"
                          />
                        </div>
                      )}
                      {hasQuote && (
                        <div className="hero-quote-card">
                          <div className="quote-mark-icon" aria-hidden="true">
                            <Quote className="w-7 h-7 text-emerald" />
                          </div>
                          <blockquote className="hero-quote-text">
                            “{config.quote}”
                          </blockquote>
                          {(practitionerName || config.quoteAuthor || practitionerCredentials) && (
                            <div className="hero-practitioner-meta">
                              {practitionerName && <strong>{practitionerName}</strong>}
                              {(config.quoteAuthor || practitionerCredentials) && (
                                <span>
                                  {config.quoteAuthor && !practitionerName
                                    ? config.quoteAuthor
                                    : (config.quoteAuthor && !config.quoteAuthor.toLowerCase().startsWith(practitionerName.toLowerCase())
                                      ? config.quoteAuthor
                                      : practitionerCredentials)}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </aside>
                  )}
                </div>
              </div>
            </section>

            {/* CONCERN CARDS SECTION */}
            {concernsHeading && concernCards.length > 0 && (
              <section className="sanctuary-concerns-section" aria-labelledby="h-concerns">
                <div className="sanctuary-container">
                  <div className="section-header-centered">
                    <h2 id="h-concerns" className="section-title">{concernsHeading}</h2>
                    {concernsSubtitle && <p className="section-desc">{concernsSubtitle}</p>}
                  </div>

                  <div className="concerns-grid">
                    {concernCards.map((card, idx) => (
                      <button
                        key={idx}
                        type="button"
                        className="concern-card"
                        onClick={() => {
                          if (card.target === 'book') onBook();
                          else navigateTo(card.target);
                        }}
                      >
                        <h3>{t(card.title)}</h3>
                        <p>{t(card.text)}</p>
                        {card.actionLabel && (
                          <span className="concern-action-link">
                            {t(card.actionLabel)} <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              </section>
            )}

            {/* APPROACH SECTION */}
            {approachHeading && (approachBody || approachPillars.length > 0) && (
              <section className="sanctuary-ethos-section">
                <div className="sanctuary-container">
                  <div className="ethos-section-inner">
                    <div className="ethos-header">
                      <h2 className="section-title">{approachHeading}</h2>
                      {approachBody && <p className="section-desc">{approachBody}</p>}
                    </div>

                    {approachPillars.length > 0 && (
                      <div className="ethos-pillars-grid">
                        {approachPillars.map((pillar, idx) => (
                          <div key={idx} className="ethos-pillar-card">
                            <div className="pillar-card-header">
                              <CheckCircle2 className="w-5 h-5 text-emerald" aria-hidden="true" />
                              <h3>{t(pillar.title)}</h3>
                            </div>
                            <p>{t(pillar.text)}</p>
                          </div>
                        ))}
                      </div>
                    )}

                    {approachCta && (
                      <div className="ethos-bottom-cta">
                        <button type="button" className="btn-primary-action" onClick={onBook}>
                          {approachCta}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            )}

            {/* HOW BOOKING WORKS */}
            {howItWorksHeading && howItWorksSteps.length > 0 && (
              <section className="sanctuary-steps-section" aria-labelledby="h-how-works">
                <div className="sanctuary-container">
                  <div className="section-header-centered">
                    <h2 id="h-how-works" className="section-title">{howItWorksHeading}</h2>
                    {howItWorksSubtitle && <p className="section-desc">{howItWorksSubtitle}</p>}
                  </div>

                  <ol className="how-steps-grid">
                    {howItWorksSteps.map((st, idx) => (
                      <li key={idx} className="how-step-card">
                        <span className="how-step-num">{idx + 1}</span>
                        <h3>{t(st.title)}</h3>
                        <p>{t(st.text)}</p>
                      </li>
                    ))}
                  </ol>
                </div>
              </section>
            )}

            {/* PRACTICAL DETAILS & PRICING */}
            {(sanctuaryHeading || (pricingHeading && (hourlyRateEtb > 0 || depositFeeEtb > 0))) && (
              <section className="sanctuary-care-section">
                <div className="sanctuary-container">
                  {sanctuaryHeading && (
                    <>
                      <div className="section-header-centered">
                        <h2 className="section-title">{sanctuaryHeading}</h2>
                        {sanctuarySubtitle && <p className="section-desc">{sanctuarySubtitle}</p>}
                      </div>

                      <div className="sanctuary-trio-grid">
                        {hoursHeading && (
                          <div className="sanctuary-feature-card">
                            <div className="feature-card-header">
                              <Clock className="w-5 h-5 text-emerald feature-inline-icon" aria-hidden="true" />
                              <h3>{hoursHeading}</h3>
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
                        )}

                        {locationText && locationHeading && (
                          <div className="sanctuary-feature-card">
                            <div className="feature-card-header">
                              <MapPin className="w-5 h-5 text-emerald feature-inline-icon" aria-hidden="true" />
                              <h3>{locationHeading}</h3>
                            </div>
                            <p>{locationText}</p>
                            {mapsUrl && (
                              <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="feature-map-link">
                                <span>Open in Google Maps</span>
                                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                              </a>
                            )}
                          </div>
                        )}

                        {confidentialityText && confidentialityHeading && (
                          <div className="sanctuary-feature-card">
                            <div className="feature-card-header">
                              <Shield className="w-5 h-5 text-emerald feature-inline-icon" aria-hidden="true" />
                              <h3>{confidentialityHeading}</h3>
                            </div>
                            <p>{confidentialityText}</p>
                          </div>
                        )}
                      </div>
                    </>
                  )}

                  {pricingHeading && (hourlyRateEtb > 0 || depositFeeEtb > 0) && (
                    <div className="sanctuary-pricing-strip">
                      <div className="pricing-info">
                        {pricingTag && <span className="pricing-tag">{pricingTag}</span>}
                        <h3>{pricingHeading}</h3>
                        {pricingBody && <p>{pricingBody}</p>}
                      </div>
                      {pricingCta && (
                        <button type="button" className="btn-primary-action" onClick={onBook}>
                          {pricingCta}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* FAQ */}
            {faqHeading && faqItems.length > 0 && (
              <section className="sanctuary-faq-section" aria-labelledby="h-faq">
                <div className="sanctuary-container">
                  <div className="faq-split-layout">
                    <div className="faq-intro-col">
                      <h2 id="h-faq" className="section-title">{faqHeading}</h2>
                      {faqSubtitle && <p className="section-desc">{faqSubtitle}</p>}
                      <button type="button" className="btn-secondary-action" onClick={() => navigateTo('resources')}>
                        <FileDown className="w-4 h-4 mr-2" />
                        <span>Browse Resources</span>
                      </button>
                    </div>

                    <div className="faq-accordion-list">
                      {faqItems.map((item, idx) => (
                        <details key={idx} className="faq-item">
                          <summary>{t(item.question)}</summary>
                          <div className="faq-answer">
                            <p>{t(item.answer)}</p>
                          </div>
                        </details>
                      ))}
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* CTA BANNER */}
            {readyBannerHeading && (
              <section className="sanctuary-ready-section">
                <div className="sanctuary-container">
                  <div className="cta-banner-strip">
                    <div className="banner-content">
                      <h3>{readyBannerHeading}</h3>
                      {readyBannerBody && <p>{readyBannerBody}</p>}
                    </div>
                    {readyBannerCta && (
                      <div className="banner-cta-actions">
                        <button type="button" className="btn-banner-action" onClick={onBook}>
                          {readyBannerCta}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            )}
          </div>
        )}

        {/* ================= PAGE 2: WORKSHOPS ================= */}
        {activePage === 'workshops' && (
          <div className="page-view workshops-page-view">
            <div className="sanctuary-container">
              <header className="page-header">
                <h1 className="page-title">{t(sc.workshopsHeading) || 'Workshops'}</h1>
                {t(sc.workshopsSubtitle) && (
                  <p className="page-subtitle">{t(sc.workshopsSubtitle)}</p>
                )}

                <div className="poster-tabs-row">
                  <button
                    type="button"
                    className={`poster-tab-btn ${activePosterTab === 'latest' ? 'active' : ''}`}
                    onClick={() => setActivePosterTab('latest')}
                  >
                    Upcoming ({config.trainingPosters?.filter(p => p.category === 'latest').length || 0})
                  </button>
                  <button
                    type="button"
                    className={`poster-tab-btn ${activePosterTab === 'previous' ? 'active' : ''}`}
                    onClick={() => setActivePosterTab('previous')}
                  >
                    Previous ({config.trainingPosters?.filter(p => p.category === 'previous').length || 0})
                  </button>
                </div>
              </header>

              <div className="posters-grid">
                {filteredPosters.length === 0 ? (
                  <div className="posters-empty-card">
                    <BookOpen className="w-8 h-8 text-muted mb-2" />
                    <p>No {activePosterTab} workshops currently published.</p>
                    <span className="empty-subtext">Individual appointments remain open for booking.</span>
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

              {t(sc.workshopsCtaHeading) && (
                <div className="page-bottom-cta-strip">
                  <div>
                    <h3>{t(sc.workshopsCtaHeading)}</h3>
                    {t(sc.workshopsCtaBody) && <p>{t(sc.workshopsCtaBody)}</p>}
                  </div>
                  <button type="button" className="btn-primary-action" onClick={onBook}>
                    {heroPrimaryCta || 'Book an Appointment'}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================= PAGE 3: ARTICLES ================= */}
        {activePage === 'articles' && (
          <div className="page-view articles-page-view">
            <div className="sanctuary-container">
              <header className="page-header">
                <h1 className="page-title">{t(sc.articlesHeading) || 'Articles'}</h1>
                {t(sc.articlesSubtitle) && (
                  <p className="page-subtitle">{t(sc.articlesSubtitle)}</p>
                )}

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
                    <p>No articles published yet.</p>
                  </div>
                ) : (
                  filteredPosts.map(post => {
                    const authorDisplay = (post.authorName || '').trim() || practitionerName || practiceTitle;
                    return (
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
                            {authorDisplay && (
                              <>
                                <span className="author-avatar-dot" />
                                <span className="author-name-text">{authorDisplay}</span>
                              </>
                            )}
                          </div>
                          <button type="button" className="article-read-btn" tabIndex={-1} aria-hidden="true">
                            <span>Read Article</span>
                            <ChevronDown className="w-3.5 h-3.5 -rotate-90" />
                          </button>
                        </div>
                      </article>
                    );
                  })
                )}
              </div>

              {t(sc.articlesCtaHeading) && (
                <div className="page-bottom-cta-strip">
                  <div>
                    <h3>{t(sc.articlesCtaHeading)}</h3>
                    {t(sc.articlesCtaBody) && <p>{t(sc.articlesCtaBody)}</p>}
                  </div>
                  <button type="button" className="btn-primary-action" onClick={onBook}>
                    {heroPrimaryCta || 'Book an Appointment'}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================= PAGE 4: RESOURCES ================= */}
        {activePage === 'resources' && (
          <div className="page-view resources-page-view">
            <div className="sanctuary-container">
              <header className="page-header">
                <h1 className="page-title">{t(sc.resourcesHeading) || 'Resources'}</h1>
                {t(sc.resourcesSubtitle) && (
                  <p className="page-subtitle">{t(sc.resourcesSubtitle)}</p>
                )}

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

              <div className="materials-grid">
                {loadingContent ? (
                  <div className="materials-empty-card">
                    <p>Loading resources...</p>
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
                    <p>No downloadable resources available yet.</p>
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

              {t(sc.resourcesCtaHeading) && (
                <div className="page-bottom-cta-strip">
                  <div>
                    <h3>{t(sc.resourcesCtaHeading)}</h3>
                    {t(sc.resourcesCtaBody) && <p>{t(sc.resourcesCtaBody)}</p>}
                  </div>
                  <button type="button" className="btn-primary-action" onClick={onBook}>
                    {heroPrimaryCta || 'Book an Appointment'}
                  </button>
                </div>
              )}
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
                  {practiceTitle && <strong>{practiceTitle}</strong>}
                </div>
                {footerTagline && (
                  <p className="footer-tagline">{footerTagline}</p>
                )}
                {locationText && (
                  <p className="footer-location">
                    <MapPin className="w-4 h-4 text-emerald" aria-hidden="true" />
                    <span>{locationText}</span>
                  </p>
                )}
                {mapsUrl && (
                  <p className="footer-map-row">
                    <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="footer-map-link">
                      Open in Google Maps <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  </p>
                )}
                {(config.contactPhone || config.contactEmail) && (
                  <p className="footer-contact-row">
                    {config.contactPhone && <a href={`tel:${config.contactPhone}`}>{config.contactPhone}</a>}
                    {config.contactPhone && config.contactEmail && ' · '}
                    {config.contactEmail && <a href={`mailto:${config.contactEmail}`}>{config.contactEmail}</a>}
                  </p>
                )}
              </div>

              <div className="footer-hours-col">
                <span className="footer-col-heading">{hoursHeading || 'Hours'}</span>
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
                <span className="footer-col-heading">Pages</span>
                <ul className="footer-links-list">
                  <li>
                    <button type="button" onClick={() => navigateTo('sanctuary')}>Home</button>
                  </li>
                  <li>
                    <button type="button" onClick={() => navigateTo('workshops')}>Workshops</button>
                  </li>
                  <li>
                    <button type="button" onClick={() => navigateTo('articles')}>Articles</button>
                  </li>
                  <li>
                    <button type="button" onClick={() => navigateTo('resources')}>Resources</button>
                  </li>
                  <li>
                    <button type="button" onClick={onBook} className="footer-book-link">Book an Appointment</button>
                  </li>
                </ul>
              </div>

              <div className="footer-access-col">
                <span className="footer-col-heading">Access</span>
                <ul className="footer-links-list">
                  <li>
                    <button type="button" onClick={onBook} className="footer-book-link">
                      Schedule Appointment
                    </button>
                  </li>
                  <li>
                    <a href="/client" className="footer-portal-link">
                      Client Portal
                    </a>
                  </li>
                  <li>
                    <a href="/adminme/" className="footer-portal-link">
                      Practice Admin
                    </a>
                  </li>
                </ul>
              </div>
            </div>

            <div className="footer-bottom-bar">
              <p>
                &copy; {CURRENT_YEAR} {[practiceTitle, practitionerCredentials, cityText].filter(Boolean).join(' · ')}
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
                  <span>Book an Appointment</span>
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

            {((selectedPost.authorName || '').trim() || practitionerName || practiceTitle) && (
              <div className="article-modal-author">
                <div className="author-avatar-img">
                  {((selectedPost.authorName || '').trim() || practitionerName || practiceTitle).charAt(0).toUpperCase()}
                </div>
                <div>
                  <strong>{(selectedPost.authorName || '').trim() || practitionerName || practiceTitle}</strong>
                  {(practitionerCredentials || cityText) && (
                    <span>{[practitionerCredentials, cityText].filter(Boolean).join(' · ')}</span>
                  )}
                </div>
              </div>
            )}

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
                <h3>Would you like to discuss this further?</h3>
                <p>
                  {locationText
                    ? `In-person appointments are available at ${locationText}.`
                    : 'In-person appointments are available.'}
                </p>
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
                  <span>{heroPrimaryCta || 'Book an Appointment'}</span>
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
          <span>To install on iOS: tap Safari Share (⎋), then "Add to Home Screen" (⊞).</span>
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
