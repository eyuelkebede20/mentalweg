import { z } from 'zod';
import { db } from '../db';
import { settingsTable } from '../db/schema';
import { env } from '../env';
import { eq } from 'drizzle-orm';
import { LEGACY_VERIFIER_TYPO } from '../db/legacyDefaults';

export const TrainingPosterSchema = z.object({
  id: z.string(),
  title: z.string(),
  date: z.string(),
  category: z.enum(['latest', 'previous']).default('latest'),
  imageUrl: z.string(),
  description: z.string(),
});

export type TrainingPoster = z.infer<typeof TrainingPosterSchema>;

export const PaymentAccountConfigSchema = z.object({
  id: z.string().default(() => `acc-${Date.now()}`),
  provider: z.string().default('telebirr'),
  accountNumber: z.string().default(''),
  holderName: z.string().default(''),
  instructions: z.string().nullable().optional(),
  active: z.boolean().default(true),
});

export type PaymentAccountConfig = z.infer<typeof PaymentAccountConfigSchema>;

export const ConcernCardSchema = z.object({
  title: z.string().max(120),
  text: z.string().max(320),
  actionLabel: z.string().max(80).default('Book an appointment'),
  target: z.enum(['book', 'workshops', 'articles', 'resources']).default('book'),
});

export const ApproachPillarSchema = z.object({
  title: z.string().max(120),
  text: z.string().max(360),
});

export const HowItWorksStepSchema = z.object({
  title: z.string().max(120),
  text: z.string().max(360),
});

export const FaqItemSchema = z.object({
  question: z.string().max(240),
  answer: z.string().max(1000),
});

export const DEFAULT_CONCERN_CARDS = [
  {
    title: 'Stress & Overwhelm',
    text: 'Support for persistent worry, tension, and daily pressures.',
    actionLabel: 'Book an appointment',
    target: 'book' as const,
  },
  {
    title: 'Work & Burnout',
    text: 'Navigating career fatigue, boundaries, and sustainable pacing.',
    actionLabel: 'Book an appointment',
    target: 'book' as const,
  },
  {
    title: 'Life Transitions',
    text: 'Adjusting to personal changes, relocation, or loss at your own pace.',
    actionLabel: 'Explore resources',
    target: 'resources' as const,
  },
];

export const DEFAULT_APPROACH_PILLARS = [
  {
    title: 'Confidentiality',
    text: 'No clinical notes or reasons for visit are recorded during online booking.',
  },
  {
    title: 'Dedicated Time',
    text: 'Focused {duration}-minute in-person appointments without double-booking.',
  },
  {
    title: 'Clear Scheduling',
    text: 'Book online with transparent availability and upfront scheduling fees.',
  },
];

export const DEFAULT_HOW_IT_WORKS_STEPS = [
  {
    title: 'Choose a Time',
    text: 'Select an open {duration}-minute slot in your preferred clock format.',
  },
  {
    title: 'Confirm Scheduling Fee',
    text: 'Transfer ETB {fee} via {providers} and submit your transaction reference.',
  },
  {
    title: 'Attend In Person',
    text: 'Visit {location} for your scheduled {duration}-minute appointment.',
  },
];

export const DEFAULT_FAQ_ITEMS = [
  {
    question: 'Is my booking confidential?',
    answer: 'Yes. The booking form collects only your name, phone number, and optional email. No clinical notes or reasons for visit are stored.',
  },
  {
    question: 'How do Ethiopian time and GMT+3 work?',
    answer: 'You can toggle between Ethiopian local time and GMT+3 during booking. Every slot displays both times side-by-side.',
  },
  {
    question: 'How does the scheduling fee work?',
    answer: 'A non-refundable scheduling fee of ETB {fee} reserves your {duration}-minute appointment.',
  },
];

export const SiteContentSchema = z.object({
  city: z.string().max(100).default(''),
  brandSubtitle: z.string().max(120).default('In-Person Appointments'),
  pageTitleSuffix: z.string().max(120).default('Appointments'),
  metaDescription: z.string().max(320).default('Schedule an in-person appointment with {practice}.'),
  heroHeadline: z.string().max(200).default('A Quiet Space for Thoughtful Conversations'),
  heroBioFallback: z.string().max(600).default(''),
  heroPrimaryCta: z.string().max(80).default('Book an Appointment'),
  heroSecondaryCta: z.string().max(80).default('Workshops'),
  trustDurationText: z.string().max(160).default('{duration}-Min In-Person Sessions'),
  trustFeeText: z.string().max(160).default('ETB {rate} / Session · ETB {fee} Fee'),
  trustLine: z.string().max(200).default(''),
  concernsHeading: z.string().max(160).default('Areas of Support'),
  concernsSubtitle: z.string().max(400).default('Select a topic below to book an appointment or browse available resources.'),
  concernCards: z.array(ConcernCardSchema).max(12).default(DEFAULT_CONCERN_CARDS),
  approachHeading: z.string().max(160).default('Our Approach'),
  approachBody: z.string().max(800).default('Appointments at {practice} are confidential, unhurried, and structured around your goals.'),
  approachPillars: z.array(ApproachPillarSchema).max(12).default(DEFAULT_APPROACH_PILLARS),
  approachCta: z.string().max(80).default('Book an Appointment'),
  howItWorksHeading: z.string().max(160).default('How Booking Works'),
  howItWorksSubtitle: z.string().max(400).default('Simple scheduling with transparent availability and local payment.'),
  howItWorksSteps: z.array(HowItWorksStepSchema).max(8).default(DEFAULT_HOW_IT_WORKS_STEPS),
  sanctuaryHeading: z.string().max(160).default('Practical Details'),
  sanctuarySubtitle: z.string().max(400).default('Hours, location, and privacy standards for your visit.'),
  hoursHeading: z.string().max(120).default('Operating Hours'),
  locationHeading: z.string().max(120).default('Location'),
  confidentialityHeading: z.string().max(120).default('Privacy & Confidentiality'),
  confidentialityText: z.string().max(600).default('Online booking collects only contact details needed to confirm your appointment. No health information or visit reasons are stored.'),
  pricingTag: z.string().max(80).default('Scheduling Fee'),
  pricingHeading: z.string().max(160).default('Transparent Appointment Fees'),
  pricingBody: z.string().max(500).default('Each {duration}-minute session is ETB {rate}. An upfront scheduling fee of ETB {fee} via {providers} reserves your slot.'),
  pricingCta: z.string().max(80).default('Select a Time'),
  faqHeading: z.string().max(160).default('Frequently Asked Questions'),
  faqSubtitle: z.string().max(400).default('Clear answers about privacy, scheduling, fees, and what to expect.'),
  faqItems: z.array(FaqItemSchema).max(20).default(DEFAULT_FAQ_ITEMS),
  readyBannerHeading: z.string().max(200).default('Ready to schedule an appointment?'),
  readyBannerBody: z.string().max(400).default('Choose an available {duration}-minute in-person slot or explore our downloadable materials.'),
  readyBannerCta: z.string().max(80).default('Book an Appointment'),
  workshopsHeading: z.string().max(160).default('Workshops & Events'),
  workshopsSubtitle: z.string().max(500).default('Upcoming and past workshops hosted by {practice}.'),
  workshopsCtaHeading: z.string().max(160).default('Looking for an Individual Appointment?'),
  workshopsCtaBody: z.string().max(400).default('One-on-one appointments can be scheduled directly online.'),
  articlesHeading: z.string().max(160).default('Articles & Notes'),
  articlesSubtitle: z.string().max(500).default('Guides and reading published by {practice}.'),
  articlesCtaHeading: z.string().max(160).default('Have Questions?'),
  articlesCtaBody: z.string().max(400).default('Schedule an appointment to discuss any topic in person.'),
  resourcesHeading: z.string().max(160).default('Worksheets & Resources'),
  resourcesSubtitle: z.string().max(500).default('Downloadable guides and exercises available for personal use.'),
  resourcesCtaHeading: z.string().max(160).default('Need Support With These Tools?'),
  resourcesCtaBody: z.string().max(400).default('Book an individual appointment to work through these materials together.'),
  footerTagline: z.string().max(300).default('Confidential in-person appointments.'),
  bookingSlotSubtitle: z.string().max(300).default('Select an open date and time for your {duration}-minute appointment.'),
  bookingPaymentSubtitle: z.string().max(300).default('Review your selected time, transfer the scheduling fee, and enter your details below.'),
  bookingPrivacyNote: z.string().max(400).default('All details are used solely for scheduling. No health information or reason for visit is recorded.'),
  lateBookingNotice: z.string().max(400).default('Only book if you can arrive on time. The fee is non-refundable.'),
  confirmationArriveNote: z.string().max(300).default('Please arrive a few minutes before your scheduled time.'),
  confirmationLocationNote: z.string().max(300).default('In-person appointment at {location}.'),
  confirmationPrivacyNote: z.string().max(300).default('Your appointment details are kept confidential.'),
  portalLoginSubtitle: z.string().max(300).default('Sign in to review your upcoming appointments and schedule.'),
  portalSignupNotice: z.string().max(400).default('Your registration has been submitted and is awaiting approval by {practitioner}. You will receive an email once your account is activated.'),
  portalPendingNotice: z.string().max(400).default('Your account is currently pending approval by {practitioner}.'),
  portalRejectedNotice: z.string().max(400).default('Your registration was not approved. Please contact {practitioner} directly.'),
  verifiedPortalNotice: z.string().max(400).default('Welcome to your appointment management link for {practice}.'),
});

export type SiteContent = z.infer<typeof SiteContentSchema>;

export const SettingsSchema = z.object({
  practiceName: z.string().default('My Practice'),
  iconUrl: z.string().default(''),
  practitionerName: z.string().default(''),
  practitionerCredentials: z.string().default(''),
  practitionerImageUrl: z.string().default(''),
  quote: z.string().default(''),
  quoteAuthor: z.string().default(''),
  bio: z.string().default(''),
  locationText: z.string().default(''),
  contactPhone: z.string().default(''),
  contactEmail: z.string().default(''),
  googleMapsUrl: z.string().default(''),
  accentColor: z.string().default('#2f6b5c'),
  shiftStart: z.string().default('09:00'),
  shiftEnd: z.string().default('17:00'),
  hourlyRateEtb: z.number().int().default(1200),
  schedulingFeePercent: z.number().default(25),
  durationsOffered: z.array(z.number()).default([60, 90]),
  lateNoticeHours: z.number().int().min(0).max(72).default(3),
  bufferMin: z.number().default(10),
  bookingHorizonDays: z.number().default(30),
  minimumNoticeMin: z.number().default(0),
  holdDurationMin: z.number().default(20),
  receiptRetentionDays: z.number().int().min(1).default(90),
  rescheduleLeadTimeDays: z.number().int().min(0).default(7),
  rescheduleWindowWeeks: z.number().int().min(1).default(4),
  allowClientCancellation: z.boolean().default(false),
  cancellationPolicyText: z.string().default('Appointments cannot be rescheduled or cancelled within 7 days of the scheduled time. For urgent adjustments, please contact the practice directly.'),
  consentText: z.string().default('I confirm that I am booking an in-person appointment and agree to arrive on time.'),
  consentVersion: z.string().default('1.0'),
  workingHours: z.record(z.string(), z.array(z.object({
    start: z.string(),
    end: z.string()
  }))).default({
    '1': [{ start: '09:00', end: '17:00' }],
    '2': [{ start: '09:00', end: '17:00' }],
    '3': [{ start: '09:00', end: '17:00' }],
    '4': [{ start: '09:00', end: '17:00' }],
    '5': [{ start: '09:00', end: '17:00' }],
    '6': [{ start: '09:00', end: '13:00' }],
  }),
  trainingPosters: z.array(TrainingPosterSchema).default([]),
  paymentAccounts: z.array(PaymentAccountConfigSchema).default([]),
  verifierBaseUrl: z.string().default(''),
  verifierApiKey: z.string().default(''),
  siteContent: SiteContentSchema.default(() => SiteContentSchema.parse({})),
});

export type Settings = z.infer<typeof SettingsSchema>;

export type SettingsUpdateInput = Omit<Partial<Settings>, 'siteContent'> & {
  siteContent?: Partial<SiteContent>;
};

export function normalizeVerifierBaseUrl(url?: string | null): string {
  const trimmed = (url || '').trim().replace(/\/+$/, '').replace(LEGACY_VERIFIER_TYPO.from, LEGACY_VERIFIER_TYPO.to);
  if (trimmed) return trimmed;
  return (env.VERIFIER_BASE_URL || '').trim().replace(/\/+$/, '');
}

export async function getSettings(): Promise<Settings> {
  const row = db.select().from(settingsTable).limit(1).all();
  if (!row.length) {
    const defaults = SettingsSchema.parse({});
    db.insert(settingsTable).values({ data: defaults }).run();
    return defaults;
  }
  let parsed: Settings;
  const raw = typeof row[0].data === 'object' && row[0].data !== null ? (row[0].data as Record<string, any>) : {};
  try {
    parsed = SettingsSchema.parse(raw);
  } catch {
    const merged = {
      ...SettingsSchema.parse({}),
      ...raw,
      siteContent: {
        ...SiteContentSchema.parse({}),
        ...(raw.siteContent && typeof raw.siteContent === 'object' ? raw.siteContent : {}),
      },
    };
    parsed = SettingsSchema.parse(merged);
  }
  parsed.verifierBaseUrl = (parsed.verifierBaseUrl || '').trim().replace(/\/+$/, '');
  return parsed;
}

export async function updateSettings(data: SettingsUpdateInput): Promise<Settings> {
  const current = await getSettings();
  const mergedSiteContent = data.siteContent
    ? SiteContentSchema.parse({ ...current.siteContent, ...data.siteContent })
    : current.siteContent;

  const updated = {
    ...current,
    ...data,
    siteContent: mergedSiteContent,
    verifierBaseUrl: (data.verifierBaseUrl ?? current.verifierBaseUrl).trim().replace(/\/+$/, ''),
  };

  if (data.shiftStart || data.shiftEnd) {
    const sStart = data.shiftStart || current.shiftStart;
    const sEnd = data.shiftEnd || current.shiftEnd;
    const hours = { ...updated.workingHours };
    ['1', '2', '3', '4', '5'].forEach(day => {
      if (hours[day] && hours[day].length > 0) {
        hours[day] = [{ start: sStart, end: sEnd }];
      }
    });
    updated.workingHours = hours;
  }

  const valid = SettingsSchema.parse(updated);

  const existing = db.select().from(settingsTable).limit(1).all();
  if (!existing.length) {
    db.insert(settingsTable).values({ data: valid }).run();
  } else {
    db.update(settingsTable).set({ data: valid }).where(eq(settingsTable.id, existing[0].id)).run();
  }

  return valid;
}
