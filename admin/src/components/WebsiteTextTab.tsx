import type { CSSProperties } from 'react';
import { Plus, Trash2, Globe } from 'lucide-react';

export interface ConcernCardItem {
  title: string;
  text: string;
  actionLabel: string;
  target: 'book' | 'workshops' | 'articles' | 'resources';
}

export interface TitleTextItem {
  title: string;
  text: string;
}

export interface FaqItem {
  question: string;
  answer: string;
}

export interface SiteContentState {
  city: string;
  brandSubtitle: string;
  pageTitleSuffix: string;
  metaDescription: string;
  heroHeadline: string;
  heroBioFallback: string;
  heroPrimaryCta: string;
  heroSecondaryCta: string;
  trustDurationText: string;
  trustFeeText: string;
  trustLine: string;
  concernsHeading: string;
  concernsSubtitle: string;
  concernCards: ConcernCardItem[];
  approachHeading: string;
  approachBody: string;
  approachPillars: TitleTextItem[];
  approachCta: string;
  howItWorksHeading: string;
  howItWorksSubtitle: string;
  howItWorksSteps: TitleTextItem[];
  sanctuaryHeading: string;
  sanctuarySubtitle: string;
  hoursHeading: string;
  locationHeading: string;
  confidentialityHeading: string;
  confidentialityText: string;
  pricingTag: string;
  pricingHeading: string;
  pricingBody: string;
  pricingCta: string;
  faqHeading: string;
  faqSubtitle: string;
  faqItems: FaqItem[];
  readyBannerHeading: string;
  readyBannerBody: string;
  readyBannerCta: string;
  workshopsHeading: string;
  workshopsSubtitle: string;
  workshopsCtaHeading: string;
  workshopsCtaBody: string;
  articlesHeading: string;
  articlesSubtitle: string;
  articlesCtaHeading: string;
  articlesCtaBody: string;
  resourcesHeading: string;
  resourcesSubtitle: string;
  resourcesCtaHeading: string;
  resourcesCtaBody: string;
  footerTagline: string;
  bookingSlotSubtitle: string;
  bookingPaymentSubtitle: string;
  bookingPrivacyNote: string;
  lateBookingNotice: string;
  confirmationArriveNote: string;
  confirmationLocationNote: string;
  confirmationPrivacyNote: string;
  portalLoginSubtitle: string;
  portalSignupNotice: string;
  portalPendingNotice: string;
  portalRejectedNotice: string;
  verifiedPortalNotice: string;
}

export const EMPTY_SITE_CONTENT: SiteContentState = {
  city: '',
  brandSubtitle: '',
  pageTitleSuffix: '',
  metaDescription: '',
  heroHeadline: '',
  heroBioFallback: '',
  heroPrimaryCta: '',
  heroSecondaryCta: '',
  trustDurationText: '',
  trustFeeText: '',
  trustLine: '',
  concernsHeading: '',
  concernsSubtitle: '',
  concernCards: [],
  approachHeading: '',
  approachBody: '',
  approachPillars: [],
  approachCta: '',
  howItWorksHeading: '',
  howItWorksSubtitle: '',
  howItWorksSteps: [],
  sanctuaryHeading: '',
  sanctuarySubtitle: '',
  hoursHeading: '',
  locationHeading: '',
  confidentialityHeading: '',
  confidentialityText: '',
  pricingTag: '',
  pricingHeading: '',
  pricingBody: '',
  pricingCta: '',
  faqHeading: '',
  faqSubtitle: '',
  faqItems: [],
  readyBannerHeading: '',
  readyBannerBody: '',
  readyBannerCta: '',
  workshopsHeading: '',
  workshopsSubtitle: '',
  workshopsCtaHeading: '',
  workshopsCtaBody: '',
  articlesHeading: '',
  articlesSubtitle: '',
  articlesCtaHeading: '',
  articlesCtaBody: '',
  resourcesHeading: '',
  resourcesSubtitle: '',
  resourcesCtaHeading: '',
  resourcesCtaBody: '',
  footerTagline: '',
  bookingSlotSubtitle: '',
  bookingPaymentSubtitle: '',
  bookingPrivacyNote: '',
  lateBookingNotice: '',
  confirmationArriveNote: '',
  confirmationLocationNote: '',
  confirmationPrivacyNote: '',
  portalLoginSubtitle: '',
  portalSignupNotice: '',
  portalPendingNotice: '',
  portalRejectedNotice: '',
  verifiedPortalNotice: '',
};

interface WebsiteTextTabProps {
  siteContent: SiteContentState;
  onChange: (next: SiteContentState) => void;
}

const sectionCardStyle: CSSProperties = {
  background: 'var(--off)',
  border: '1px solid var(--line)',
  borderRadius: '10px',
  padding: '1.25rem',
  marginBottom: '1.25rem',
};

const grid2Style: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
  gap: '14px',
};

export default function WebsiteTextTab({ siteContent, onChange }: WebsiteTextTabProps) {
  const setField = <K extends keyof SiteContentState>(key: K, value: SiteContentState[K]) => {
    onChange({ ...siteContent, [key]: value });
  };

  const renderTextInput = (label: string, key: keyof SiteContentState, multiline = false) => {
    const val = String(siteContent[key] ?? '');
    const id = `sc-${String(key)}`;
    return (
      <div className="admin-form-group" style={{ marginBottom: '10px' }}>
        <label className="admin-label" htmlFor={id}>{label}</label>
        {multiline ? (
          <textarea
            id={id}
            rows={2}
            value={val}
            onChange={e => setField(key, e.target.value as any)}
            className="admin-textarea"
            style={{ minHeight: '64px' }}
          />
        ) : (
          <input
            id={id}
            type="text"
            value={val}
            onChange={e => setField(key, e.target.value as any)}
            className="admin-input"
          />
        )}
      </div>
    );
  };

  return (
    <div style={{ background: 'var(--card)', border: '1px solid var(--line)', padding: '1.75rem', borderRadius: '12px', marginBottom: '1.5rem' }}>
      <div style={{ marginBottom: '1.25rem' }}>
        <h2 style={{ fontSize: '18px', margin: '0 0 6px', color: 'var(--ink)', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Globe className="w-5 h-5 text-acc" /> Website Text & Copy
        </h2>
        <p style={{ margin: 0, color: 'var(--mut)', fontSize: '13.5px', lineHeight: 1.5 }}>
          Edit all public website headings, descriptions, cards, steps, FAQs, and portal notices. Leaving any field or list empty hides that element or section.
        </p>
        <div style={{ marginTop: '10px', padding: '10px 12px', borderRadius: '8px', background: 'var(--accbg)', color: 'var(--acct)', fontSize: '12px' }}>
          <strong>Supported tokens:</strong>{' '}
          <code>{'{practice}'}</code>, <code>{'{practitioner}'}</code>, <code>{'{city}'}</code>, <code>{'{location}'}</code>, <code>{'{duration}'}</code>, <code>{'{rate}'}</code>, <code>{'{fee}'}</code>, <code>{'{providers}'}</code>
        </div>
      </div>

      {/* 1. Branding, City & SEO Meta */}
      <div style={sectionCardStyle}>
        <h3 style={{ fontSize: '15px', margin: '0 0 12px', color: 'var(--ink)' }}>Header, City & Page Metadata</h3>
        <div style={grid2Style}>
          {renderTextInput('City', 'city')}
          {renderTextInput('Navbar Subtitle', 'brandSubtitle')}
          {renderTextInput('Page Title Suffix', 'pageTitleSuffix')}
        </div>
        {renderTextInput('Meta Description (SEO / Open Graph)', 'metaDescription', true)}
      </div>

      {/* 2. Hero */}
      <div style={sectionCardStyle}>
        <h3 style={{ fontSize: '15px', margin: '0 0 12px', color: 'var(--ink)' }}>Hero Section</h3>
        {renderTextInput('Hero Headline', 'heroHeadline')}
        {renderTextInput('Hero Bio Fallback (shown if Practice Bio is empty)', 'heroBioFallback', true)}
        <div style={grid2Style}>
          {renderTextInput('Primary Button Label', 'heroPrimaryCta')}
          {renderTextInput('Secondary Button Label', 'heroSecondaryCta')}
          {renderTextInput('Trust Item: Duration', 'trustDurationText')}
          {renderTextInput('Trust Item: Fee', 'trustFeeText')}
        </div>
        {renderTextInput('Extra Trust Line (leave empty to hide)', 'trustLine')}
      </div>

      {/* 3. Concerns Cards */}
      <div style={sectionCardStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', gap: '10px', flexWrap: 'wrap' }}>
          <h3 style={{ fontSize: '15px', margin: 0, color: 'var(--ink)' }}>Topic / Concern Cards ({siteContent.concernCards.length})</h3>
          <button
            type="button"
            className="btn-admin-secondary"
            onClick={() => setField('concernCards', [
              ...siteContent.concernCards,
              { title: '', text: '', actionLabel: 'Book an appointment', target: 'book' },
            ])}
          >
            <Plus className="w-4 h-4" /> Add Card
          </button>
        </div>
        <div style={grid2Style}>
          {renderTextInput('Section Heading', 'concernsHeading')}
          {renderTextInput('Section Subtitle', 'concernsSubtitle')}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '8px' }}>
          {siteContent.concernCards.map((card, idx) => (
            <div key={idx} style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: '8px', padding: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <strong style={{ fontSize: '12px', color: 'var(--mut)' }}>Card #{idx + 1}</strong>
                <button
                  type="button"
                  onClick={() => setField('concernCards', siteContent.concernCards.filter((_, i) => i !== idx))}
                  style={{ background: 'transparent', border: 'none', color: 'var(--danger)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '12px' }}
                >
                  <Trash2 className="w-3.5 h-3.5" /> Remove
                </button>
              </div>
              <div style={grid2Style}>
                <input
                  type="text"
                  placeholder="Card title"
                  value={card.title}
                  onChange={e => {
                    const next = [...siteContent.concernCards];
                    next[idx] = { ...card, title: e.target.value };
                    setField('concernCards', next);
                  }}
                  className="admin-input"
                />
                <input
                  type="text"
                  placeholder="Link label"
                  value={card.actionLabel}
                  onChange={e => {
                    const next = [...siteContent.concernCards];
                    next[idx] = { ...card, actionLabel: e.target.value };
                    setField('concernCards', next);
                  }}
                  className="admin-input"
                />
                <select
                  value={card.target}
                  onChange={e => {
                    const next = [...siteContent.concernCards];
                    next[idx] = { ...card, target: e.target.value as ConcernCardItem['target'] };
                    setField('concernCards', next);
                  }}
                  className="admin-select"
                >
                  <option value="book">Target: Booking</option>
                  <option value="workshops">Target: Workshops</option>
                  <option value="articles">Target: Articles</option>
                  <option value="resources">Target: Resources</option>
                </select>
              </div>
              <textarea
                rows={2}
                placeholder="Card description"
                value={card.text}
                onChange={e => {
                  const next = [...siteContent.concernCards];
                  next[idx] = { ...card, text: e.target.value };
                  setField('concernCards', next);
                }}
                className="admin-textarea"
                style={{ minHeight: '56px', marginTop: '8px' }}
              />
            </div>
          ))}
        </div>
      </div>

      {/* 4. Approach Section */}
      <div style={sectionCardStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', gap: '10px', flexWrap: 'wrap' }}>
          <h3 style={{ fontSize: '15px', margin: 0, color: 'var(--ink)' }}>Approach Section ({siteContent.approachPillars.length} pillars)</h3>
          <button
            type="button"
            className="btn-admin-secondary"
            onClick={() => setField('approachPillars', [...siteContent.approachPillars, { title: '', text: '' }])}
          >
            <Plus className="w-4 h-4" /> Add Pillar
          </button>
        </div>
        <div style={grid2Style}>
          {renderTextInput('Approach Heading', 'approachHeading')}
          {renderTextInput('Approach Button Label', 'approachCta')}
        </div>
        {renderTextInput('Approach Body', 'approachBody', true)}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '8px' }}>
          {siteContent.approachPillars.map((pillar, idx) => (
            <div key={idx} style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: '8px', padding: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <strong style={{ fontSize: '12px', color: 'var(--mut)' }}>Pillar #{idx + 1}</strong>
                <button
                  type="button"
                  onClick={() => setField('approachPillars', siteContent.approachPillars.filter((_, i) => i !== idx))}
                  style={{ background: 'transparent', border: 'none', color: 'var(--danger)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '12px' }}
                >
                  <Trash2 className="w-3.5 h-3.5" /> Remove
                </button>
              </div>
              <input
                type="text"
                placeholder="Pillar title"
                value={pillar.title}
                onChange={e => {
                  const next = [...siteContent.approachPillars];
                  next[idx] = { ...pillar, title: e.target.value };
                  setField('approachPillars', next);
                }}
                className="admin-input"
                style={{ marginBottom: '8px' }}
              />
              <textarea
                rows={2}
                placeholder="Pillar description"
                value={pillar.text}
                onChange={e => {
                  const next = [...siteContent.approachPillars];
                  next[idx] = { ...pillar, text: e.target.value };
                  setField('approachPillars', next);
                }}
                className="admin-textarea"
                style={{ minHeight: '56px' }}
              />
            </div>
          ))}
        </div>
      </div>

      {/* 5. How It Works */}
      <div style={sectionCardStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', gap: '10px', flexWrap: 'wrap' }}>
          <h3 style={{ fontSize: '15px', margin: 0, color: 'var(--ink)' }}>How Booking Works ({siteContent.howItWorksSteps.length} steps)</h3>
          <button
            type="button"
            className="btn-admin-secondary"
            onClick={() => setField('howItWorksSteps', [...siteContent.howItWorksSteps, { title: '', text: '' }])}
          >
            <Plus className="w-4 h-4" /> Add Step
          </button>
        </div>
        <div style={grid2Style}>
          {renderTextInput('Section Heading', 'howItWorksHeading')}
          {renderTextInput('Section Subtitle', 'howItWorksSubtitle')}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '8px' }}>
          {siteContent.howItWorksSteps.map((st, idx) => (
            <div key={idx} style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: '8px', padding: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <strong style={{ fontSize: '12px', color: 'var(--mut)' }}>Step #{idx + 1}</strong>
                <button
                  type="button"
                  onClick={() => setField('howItWorksSteps', siteContent.howItWorksSteps.filter((_, i) => i !== idx))}
                  style={{ background: 'transparent', border: 'none', color: 'var(--danger)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '12px' }}
                >
                  <Trash2 className="w-3.5 h-3.5" /> Remove
                </button>
              </div>
              <input
                type="text"
                placeholder="Step title"
                value={st.title}
                onChange={e => {
                  const next = [...siteContent.howItWorksSteps];
                  next[idx] = { ...st, title: e.target.value };
                  setField('howItWorksSteps', next);
                }}
                className="admin-input"
                style={{ marginBottom: '8px' }}
              />
              <textarea
                rows={2}
                placeholder="Step description"
                value={st.text}
                onChange={e => {
                  const next = [...siteContent.howItWorksSteps];
                  next[idx] = { ...st, text: e.target.value };
                  setField('howItWorksSteps', next);
                }}
                className="admin-textarea"
                style={{ minHeight: '56px' }}
              />
            </div>
          ))}
        </div>
      </div>

      {/* 6. Practical Details & Pricing */}
      <div style={sectionCardStyle}>
        <h3 style={{ fontSize: '15px', margin: '0 0 12px', color: 'var(--ink)' }}>Location, Hours, Confidentiality & Pricing Strip</h3>
        <div style={grid2Style}>
          {renderTextInput('Practical Details Heading', 'sanctuaryHeading')}
          {renderTextInput('Practical Details Subtitle', 'sanctuarySubtitle')}
          {renderTextInput('Hours Card Heading', 'hoursHeading')}
          {renderTextInput('Location Card Heading', 'locationHeading')}
          {renderTextInput('Confidentiality Card Heading', 'confidentialityHeading')}
        </div>
        {renderTextInput('Confidentiality Card Text', 'confidentialityText', true)}
        <div style={grid2Style}>
          {renderTextInput('Pricing Tag', 'pricingTag')}
          {renderTextInput('Pricing Heading', 'pricingHeading')}
          {renderTextInput('Pricing Button Label', 'pricingCta')}
        </div>
        {renderTextInput('Pricing Body', 'pricingBody', true)}
      </div>

      {/* 7. FAQ */}
      <div style={sectionCardStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', gap: '10px', flexWrap: 'wrap' }}>
          <h3 style={{ fontSize: '15px', margin: 0, color: 'var(--ink)' }}>FAQ Items ({siteContent.faqItems.length})</h3>
          <button
            type="button"
            className="btn-admin-secondary"
            onClick={() => setField('faqItems', [...siteContent.faqItems, { question: '', answer: '' }])}
          >
            <Plus className="w-4 h-4" /> Add FAQ
          </button>
        </div>
        <div style={grid2Style}>
          {renderTextInput('FAQ Heading', 'faqHeading')}
          {renderTextInput('FAQ Subtitle', 'faqSubtitle')}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '8px' }}>
          {siteContent.faqItems.map((item, idx) => (
            <div key={idx} style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: '8px', padding: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <strong style={{ fontSize: '12px', color: 'var(--mut)' }}>FAQ #{idx + 1}</strong>
                <button
                  type="button"
                  onClick={() => setField('faqItems', siteContent.faqItems.filter((_, i) => i !== idx))}
                  style={{ background: 'transparent', border: 'none', color: 'var(--danger)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '12px' }}
                >
                  <Trash2 className="w-3.5 h-3.5" /> Remove
                </button>
              </div>
              <input
                type="text"
                placeholder="Question"
                value={item.question}
                onChange={e => {
                  const next = [...siteContent.faqItems];
                  next[idx] = { ...item, question: e.target.value };
                  setField('faqItems', next);
                }}
                className="admin-input"
                style={{ marginBottom: '8px' }}
              />
              <textarea
                rows={2}
                placeholder="Answer"
                value={item.answer}
                onChange={e => {
                  const next = [...siteContent.faqItems];
                  next[idx] = { ...item, answer: e.target.value };
                  setField('faqItems', next);
                }}
                className="admin-textarea"
                style={{ minHeight: '60px' }}
              />
            </div>
          ))}
        </div>
      </div>

      {/* 8. Call-to-Action & Subpages */}
      <div style={sectionCardStyle}>
        <h3 style={{ fontSize: '15px', margin: '0 0 12px', color: 'var(--ink)' }}>Call-to-Action Banner & Subpages</h3>
        <div style={grid2Style}>
          {renderTextInput('Bottom CTA Heading', 'readyBannerHeading')}
          {renderTextInput('Bottom CTA Button', 'readyBannerCta')}
        </div>
        {renderTextInput('Bottom CTA Body', 'readyBannerBody', true)}
        <div style={grid2Style}>
          {renderTextInput('Workshops Page Heading', 'workshopsHeading')}
          {renderTextInput('Workshops Page Subtitle', 'workshopsSubtitle')}
          {renderTextInput('Workshops CTA Heading', 'workshopsCtaHeading')}
          {renderTextInput('Workshops CTA Body', 'workshopsCtaBody')}
          {renderTextInput('Articles Page Heading', 'articlesHeading')}
          {renderTextInput('Articles Page Subtitle', 'articlesSubtitle')}
          {renderTextInput('Articles CTA Heading', 'articlesCtaHeading')}
          {renderTextInput('Articles CTA Body', 'articlesCtaBody')}
          {renderTextInput('Resources Page Heading', 'resourcesHeading')}
          {renderTextInput('Resources Page Subtitle', 'resourcesSubtitle')}
          {renderTextInput('Resources CTA Heading', 'resourcesCtaHeading')}
          {renderTextInput('Resources CTA Body', 'resourcesCtaBody')}
        </div>
      </div>

      {/* 9. Footer, Booking & Portal Notices */}
      <div style={sectionCardStyle}>
        <h3 style={{ fontSize: '15px', margin: '0 0 12px', color: 'var(--ink)' }}>Footer, Booking Notes & Portal Notices</h3>
        {renderTextInput('Footer Tagline', 'footerTagline', true)}
        <div style={grid2Style}>
          {renderTextInput('Booking Slot Step Subtitle', 'bookingSlotSubtitle')}
          {renderTextInput('Booking Payment Step Subtitle', 'bookingPaymentSubtitle')}
          {renderTextInput('Booking Privacy Note', 'bookingPrivacyNote', true)}
          {renderTextInput('Late Booking Notice', 'lateBookingNotice', true)}
          {renderTextInput('Confirmation Arrival Note', 'confirmationArriveNote')}
          {renderTextInput('Confirmation Location Note', 'confirmationLocationNote')}
          {renderTextInput('Confirmation Privacy Note', 'confirmationPrivacyNote')}
          {renderTextInput('Portal Login Subtitle', 'portalLoginSubtitle')}
          {renderTextInput('Portal Signup Notice', 'portalSignupNotice', true)}
          {renderTextInput('Portal Pending Notice', 'portalPendingNotice', true)}
          {renderTextInput('Portal Rejected Notice', 'portalRejectedNotice', true)}
          {renderTextInput('Verified Client Link Notice', 'verifiedPortalNotice', true)}
        </div>
      </div>
    </div>
  );
}
