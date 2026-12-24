import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { db, rawSqlite, runDbUpgrades } from '../src/db';
import { postsTable, materialsTable, settingsTable } from '../src/db/schema';
import {
  LEGACY_DEMO_AUTHOR,
  LEGACY_DEMO_POST_SLUGS,
  LEGACY_STOCK_PAYMENT_ACCOUNTS,
  LEGACY_STOCK_POSTERS,
  LEGACY_STOCK_SETTINGS,
} from '../src/db/legacyDefaults';
import { seedContent } from '../src/db/seedContent';
import { buildApp, injectSettingsIntoHtml } from '../src/app';
import { getSettings } from '../src/services/settings.service';
import { computeSchedulingFeeCents } from '../src/services/hold.service';
import { validateVerifiedReceiver } from '../src/services/payment.service';
import { verifyReceipt } from '../src/services/verifier.service';
import { interpolateSiteTokens } from '../src/utils/siteTokens';
import { loginTestAdmin } from './helpers';

function collectSourceFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === 'dev-dist') continue;
      collectSourceFiles(full, out);
    } else if (/\.(ts|tsx|js|jsx|html|css)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

describe('T15: Settings-driven content & zero hardcoded practice details', () => {
  let app: any;

  beforeAll(async () => {
    app = await buildApp();
    await app.ready();
  }, 30000);

  afterAll(async () => {
    if (app) await app.close();
  });

  beforeEach(() => {
    db.delete(settingsTable).run();
    db.delete(postsTable).run();
    db.delete(materialsTable).run();
  });

  it('returns neutral defaults from GET /api/public/config', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/public/config' });
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);

    expect(body.practiceName).toBe('My Practice');
    expect(body.practitionerName).toBe('');
    expect(body.practitionerCredentials).toBe('');
    expect(body.quote).toBe('');
    expect(body.quoteAuthor).toBe('');
    expect(body.bio).toBe('');
    expect(body.locationText).toBe('');
    expect(body.trainingPosters).toEqual([]);
    expect(body.paymentAccounts).toEqual([]);
    expect(body.siteContent).toBeTruthy();
    expect(body.siteContent.trustLine).toBe('');

    const expectedFee = Math.round(
      computeSchedulingFeeCents(body.hourlyRateEtb, body.durationsOffered[0], body.schedulingFeePercent) / 100
    );
    expect(body.feeEtb).toBe(expectedFee);
    expect(body.feesByDuration[String(body.durationsOffered[0])]).toBe(expectedFee);
  });

  it('updates /api/public/config, served HTML metadata, and dynamic manifests when siteContent and names change', async () => {
    const adminCookies = await loginTestAdmin(app);
    const patchRes = await app.inject({
      method: 'PUT',
      url: '/api/admin/settings',
      cookies: adminCookies,
      payload: {
        practiceName: 'Selam Care & Co',
        practitionerName: 'Abebe Tadesse',
        practitionerCredentials: 'Counselor',
        accentColor: '#135d66',
        locationText: 'Bole Road, Addis Ababa',
        hourlyRateEtb: 1600,
        schedulingFeePercent: 25,
        siteContent: {
          city: 'Addis Ababa',
          pageTitleSuffix: 'Care',
          metaDescription: 'Book with {practitioner} at {practice} in {city}. Fee ETB {fee}.',
          heroHeadline: 'Welcome to {practice}',
          faqItems: [{ question: 'Where?', answer: '{location}' }],
        },
      },
    });
    expect(patchRes.statusCode).toBe(200);

    const cfgRes = await app.inject({ method: 'GET', url: '/api/public/config' });
    expect(cfgRes.statusCode).toBe(200);
    const cfg = JSON.parse(cfgRes.body);
    expect(cfg.practiceName).toBe('Selam Care & Co');
    expect(cfg.practitionerName).toBe('Abebe Tadesse');
    expect(cfg.feeEtb).toBe(400);
    expect(cfg.siteContent.city).toBe('Addis Ababa');
    expect(cfg.siteContent.heroHeadline).toBe('Welcome to {practice}');
    expect(cfg.siteContent.faqItems).toEqual([{ question: 'Where?', answer: '{location}' }]);

    const pubManifestRes = await app.inject({ method: 'GET', url: '/manifest.webmanifest' });
    expect(pubManifestRes.statusCode).toBe(200);
    const pubManifest = JSON.parse(pubManifestRes.body);
    expect(pubManifest.name).toBe('Selam Care & Co · Care');
    expect(pubManifest.short_name).toBe('Selam Care & Co');
    expect(pubManifest.theme_color).toBe('#135d66');
    expect(pubManifest.description).toBe('Book with Abebe Tadesse at Selam Care & Co in Addis Ababa. Fee ETB 400.');

    const admManifestRes = await app.inject({ method: 'GET', url: '/adminme/manifest.webmanifest' });
    expect(admManifestRes.statusCode).toBe(200);
    const admManifest = JSON.parse(admManifestRes.body);
    expect(admManifest.name).toBe('Selam Care & Co · Admin');
    expect(admManifest.theme_color).toBe('#135d66');

    const settings = await getSettings();
    const publicTemplate = fs.readFileSync(path.resolve(process.cwd(), 'public-app/index.html'), 'utf8');
    const injectedPublic = injectSettingsIntoHtml(publicTemplate, settings, 'public');
    expect(injectedPublic).toContain('<title>Selam Care &amp; Co · Care</title>');
    expect(injectedPublic).toContain('content="#135d66"');
    expect(injectedPublic).toContain('Book with Abebe Tadesse at Selam Care &amp; Co in Addis Ababa. Fee ETB 400.');

    const adminTemplate = fs.readFileSync(path.resolve(process.cwd(), 'admin/index.html'), 'utf8');
    const injectedAdmin = injectSettingsIntoHtml(adminTemplate, settings, 'admin');
    expect(injectedAdmin).toContain('<title>Selam Care &amp; Co · Admin</title>');
    expect(injectedAdmin).toContain('content="#135d66"');

    // If built dist/index.html exists, verify the live GET / route serves injected settings
    const distPublicIndex = path.resolve(process.cwd(), 'public-app/dist/index.html');
    if (fs.existsSync(distPublicIndex)) {
      const liveRoot = await app.inject({ method: 'GET', url: '/' });
      expect(liveRoot.statusCode).toBe(200);
      expect(liveRoot.body).toContain('<title>Selam Care &amp; Co · Care</title>');
    }
  });

  it('interpolates tokens consistently and falls back empty practitioner to "the practice"', () => {
    expect(
      interpolateSiteTokens('Approved by {practitioner} at {practice} ({city}) - ETB {fee} / {duration}m via {providers}', {
        practice: 'Quiet Room',
        practitioner: '',
        city: 'Hawassa',
        duration: 60,
        fee: 300,
        providers: 'Telebirr',
      })
    ).toBe('Approved by the practice at Quiet Room (Hawassa) - ETB 300 / 60m via Telebirr');
  });

  it('fails closed when verifierBaseUrl or paymentAccounts are empty', async () => {
    const settings = await getSettings();
    const recv = validateVerifiedReceiver({ verified: true, receiverAccount: '0900000000' }, 'telebirr', settings);
    expect(recv.valid).toBe(false);

    const prevVerifierUrl = process.env.VERIFIER_BASE_URL;
    delete process.env.VERIFIER_BASE_URL;
    try {
      const res = await verifyReceipt('cbe', 'FT99887766');
      expect(res.verified).toBe(false);
    } finally {
      if (prevVerifierUrl !== undefined) process.env.VERIFIER_BASE_URL = prevVerifierUrl;
    }
  });

  it('seedContent seeds no demo articles or materials', async () => {
    await seedContent();
    expect(db.select().from(postsTable).all()).toHaveLength(0);
    expect(db.select().from(materialsTable).all()).toHaveLength(0);
  });

  it('one-time upgrade (user_version=2) replaces exact stock values, unpublishes demo posts, and preserves edited values', () => {
    // 1. Stock row: should be cleaned
    const stockData = {
      ...LEGACY_STOCK_SETTINGS,
      paymentAccounts: [...LEGACY_STOCK_PAYMENT_ACCOUNTS],
      trainingPosters: [...LEGACY_STOCK_POSTERS],
    };
    const [stockRow] = db.insert(settingsTable).values({ data: stockData }).returning().all();

    db.insert(postsTable).values([
      {
        title: 'Demo Post 1',
        slug: LEGACY_DEMO_POST_SLUGS[0],
        content: 'Body',
        authorName: LEGACY_DEMO_AUTHOR,
        published: true,
      },
      {
        title: 'Edited Demo Post 2',
        slug: LEGACY_DEMO_POST_SLUGS[1],
        content: 'Body',
        authorName: 'Owner Name',
        published: true,
      },
      {
        title: 'Custom Post',
        slug: 'owner-custom-post',
        content: 'Body',
        authorName: LEGACY_DEMO_AUTHOR,
        published: true,
      },
    ]).run();

    rawSqlite.pragma('user_version = 1');
    runDbUpgrades();

    const [afterStock] = db.select().from(settingsTable).where(eq(settingsTable.id, stockRow.id)).all();
    const cleaned = afterStock.data as any;
    expect(cleaned.practiceName).toBe('My Practice');
    expect(cleaned.practitionerName).toBe('');
    expect(cleaned.practitionerCredentials).toBe('');
    expect(cleaned.quote).toBe('');
    expect(cleaned.quoteAuthor).toBe('');
    expect(cleaned.bio).toBe('');
    expect(cleaned.locationText).toBe('');
    expect(cleaned.paymentAccounts).toEqual([]);
    expect(cleaned.trainingPosters).toEqual([]);
    expect(rawSqlite.pragma('user_version', { simple: true })).toBe(2);

    const [demo1] = db.select().from(postsTable).where(eq(postsTable.slug, LEGACY_DEMO_POST_SLUGS[0])).all();
    const [demo2Edited] = db.select().from(postsTable).where(eq(postsTable.slug, LEGACY_DEMO_POST_SLUGS[1])).all();
    const [customPost] = db.select().from(postsTable).where(eq(postsTable.slug, 'owner-custom-post')).all();
    expect(demo1.published).toBe(false);
    expect(demo2Edited.published).toBe(true);
    expect(customPost.published).toBe(true);

    // 2. Edited row: owner-customized values must NEVER be touched
    db.delete(settingsTable).run();
    const editedData = {
      practiceName: 'Custom Clinic',
      practitionerName: 'Selamawit K.',
      practitionerCredentials: 'Therapist',
      quote: 'Custom quote',
      quoteAuthor: 'Selamawit K.',
      bio: 'Custom bio',
      locationText: 'Kazanchis, Addis Ababa',
      paymentAccounts: [
        {
          id: 'acc-1',
          provider: 'telebirr',
          accountNumber: '0922000000',
          holderName: 'Selamawit K.',
          instructions: 'Custom instructions',
          active: true,
        },
      ],
      trainingPosters: [
        {
          id: 'poster-1',
          title: 'Owner Edited Workshop',
          date: 'Jan 2027',
          category: 'latest',
          imageUrl: '/uploads/workshop.png',
          description: 'Owner workshop',
        },
      ],
    };
    const [editedRow] = db.insert(settingsTable).values({ data: editedData }).returning().all();
    rawSqlite.pragma('user_version = 1');
    runDbUpgrades();

    const [afterEdited] = db.select().from(settingsTable).where(eq(settingsTable.id, editedRow.id)).all();
    expect(afterEdited.data).toEqual(editedData);
  });

  it('contains no forbidden hardcoded names, addresses, stock URLs, or demo accounts in shipped source', () => {
    const root = process.cwd();
    const filesToScan = [
      ...collectSourceFiles(path.join(root, 'src')),
      ...collectSourceFiles(path.join(root, 'admin/src')),
      ...collectSourceFiles(path.join(root, 'public-app/src')),
      path.join(root, 'admin/index.html'),
      path.join(root, 'public-app/index.html'),
      path.join(root, 'admin/vite.config.ts'),
      path.join(root, 'public-app/vite.config.ts'),
    ];

    const allowlist = new Set([path.resolve(root, 'src/db/legacyDefaults.ts')]);
    const forbiddenPatterns: Array<{ label: string; regex: RegExp }> = [
      { label: 'Hana', regex: /hana/i },
      { label: 'Almaz', regex: /almaz/i },
      { label: 'YerasWEg', regex: /yerasweg/i },
      { label: 'YW initials', regex: /\bYW\b/ },
      { label: 'unsplash', regex: /unsplash/i },
      { label: 'Bulgaria', regex: /bulgaria/i },
      { label: 'African Union', regex: /african union/i },
      { label: 'demo phone 0911234567', regex: /0911234567/ },
      { label: 'demo account 1000234567891', regex: /1000234567891/ },
      { label: 'senaycreatives', regex: /senaycreatives/i },
    ];

    const violations: string[] = [];
    for (const file of filesToScan) {
      const resolved = path.resolve(file);
      if (allowlist.has(resolved) || !fs.existsSync(resolved)) continue;
      const content = fs.readFileSync(resolved, 'utf8');
      for (const { label, regex } of forbiddenPatterns) {
        if (regex.test(content)) {
          violations.push(`${path.relative(root, resolved)} matched ${label}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
