// Exact old stock default values used solely by the one-time PRAGMA user_version = 2
// upgrade in src/db/index.ts to clear unedited demo data from existing databases.

export const LEGACY_STOCK_SETTINGS = {
  practiceName: 'YerasWEg Psychology Practice',
  practitionerName: 'Dr. Hana Almaz',
  practitionerCredentials: 'Licensed Clinical Psychologist',
  quote: 'Healing begins when we find a space to speak without fear of judgment.',
  quoteAuthor: 'Dr. Hana Almaz, Clinical Psychologist',
  bio: 'A dedicated, confidential therapeutic practice providing compassionate clinical care and psychoeducation in Addis Ababa.',
  locationText: 'Bulgaria area, near the African Union, Addis Ababa',
} as const;

export const LEGACY_STOCK_PAYMENT_ACCOUNTS = [
  {
    id: 'acc-1',
    provider: 'telebirr',
    accountNumber: '0911234567',
    holderName: 'Dr. Hana Almaz',
    instructions: 'Pay via Telebirr app or *127# and attach confirmation SMS screenshot or transaction number.',
  },
  {
    id: 'acc-2',
    provider: 'cbe',
    accountNumber: '1000234567891',
    holderName: 'Dr. Hana Almaz',
    instructions: 'Transfer through Commercial Bank of Ethiopia (CBE Birr / CBE Mobile) and attach slip.',
  },
] as const;

export const LEGACY_STOCK_POSTERS = [
  {
    id: 'poster-1',
    title: 'Mindfulness & Stress Resilience in the Workplace',
    date: 'Next Cohort: Nov 2026',
    category: 'latest',
    imageUrl: 'https://images.unsplash.com/photo-1544717305-2782549b5136?auto=format&fit=crop&w=800&q=80',
    description: 'An intensive psychoeducational workshop focusing on nervous system regulation, burnout management, and daily grounding practices.',
  },
  {
    id: 'poster-2',
    title: 'Cognitive Behavioral Insights: Navigating Anxiety',
    date: 'Completed: Aug 2026',
    category: 'previous',
    imageUrl: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=800&q=80',
    description: 'Practical clinical approaches to recognizing thought spirals, body awareness, and developing constructive coping routines.',
  },
  {
    id: 'poster-3',
    title: 'Family & Adolescent Dynamic Communication',
    date: 'Completed: May 2026',
    category: 'previous',
    imageUrl: 'https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=800&q=80',
    description: 'Interactive dialogue training designed for parents and young adults to build open, empathetic boundaries.',
  },
] as const;

export const LEGACY_DEMO_POST_SLUGS = [
  'architecture-of-somatic-anxiety',
  'navigating-career-stress-and-burnout',
  'cultivating-emotional-literacy',
] as const;

export const LEGACY_DEMO_AUTHOR = 'Dr. Hana Almaz';

// A mistyped verifier domain that was saved on some installs.
export const LEGACY_VERIFIER_TYPO = { from: 'verifier.senaycreatives.org', to: 'verifier.senaycreatives.com' } as const;
