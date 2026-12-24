import Fastify from 'fastify';
import fastifyCookie from '@fastify/cookie';
import path from 'path';
import fs from 'fs';
import { env } from './env';
import { authRoutes } from './routes/auth';
import { adminRoutes } from './routes/admin';
import { publicRoutes } from './routes/public';
import { patientRoutes } from './routes/patient';
import { getAppVersionInfo } from './utils/version';
import { getUploadsDir } from './utils/paths';
import { getSettings, type Settings } from './services/settings.service';
import { formatProviderLabels, interpolateSiteTokens } from './utils/siteTokens';
import { computeSchedulingFeeCents } from './services/hold.service';

// Google Identity Services (patient sign-in) is the only third-party script/frame.
// 'unsafe-inline' for styles is needed by React style attributes; scripts stay strict.
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' https://accounts.google.com/gsi/client",
  "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://accounts.google.com/gsi/",
  "frame-src https://accounts.google.com/gsi/",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}

export function sanitizeHexColor(hex: string | undefined | null, fallback: string): string {
  const trimmed = (hex || '').trim();
  return /^#[0-9a-fA-F]{3,8}$/.test(trimmed) ? trimmed : fallback;
}

function buildTokenValues(settings: Settings) {
  const duration = settings.durationsOffered?.[0] ?? 60;
  const fee = Math.round(
    computeSchedulingFeeCents(settings.hourlyRateEtb, duration, settings.schedulingFeePercent) / 100
  );
  return {
    practice: settings.practiceName,
    practitioner: settings.practitionerName,
    city: settings.siteContent?.city || '',
    location: settings.locationText,
    duration,
    rate: settings.hourlyRateEtb,
    fee,
    providers: formatProviderLabels(settings.paymentAccounts),
  };
}

export function injectSettingsIntoHtml(
  html: string,
  settings: Settings,
  mode: 'public' | 'admin'
): string {
  const practiceName = (settings.practiceName || '').trim() || 'My Practice';
  const tokens = buildTokenValues(settings);
  const suffix = interpolateSiteTokens(settings.siteContent?.pageTitleSuffix, tokens).trim();
  const title = mode === 'admin'
    ? `${practiceName} · Admin`
    : (suffix ? `${practiceName} · ${suffix}` : practiceName);

  const rawDescription = mode === 'admin'
    ? `Practice management portal for ${practiceName}.`
    : (
        interpolateSiteTokens(settings.siteContent?.metaDescription, tokens).trim() ||
        settings.bio.trim() ||
        practiceName
      );

  const themeColor = sanitizeHexColor(
    settings.accentColor,
    mode === 'admin' ? '#121816' : '#2f6b5c'
  );
  const appShortTitle = mode === 'admin'
    ? `${practiceName.slice(0, 12)} Admin`
    : practiceName.slice(0, 24);

  const escTitle = escapeHtml(title);
  const escDesc = escapeHtml(rawDescription);
  const escPractice = escapeHtml(practiceName);
  const escTheme = escapeHtml(themeColor);
  const escShortTitle = escapeHtml(appShortTitle);

  let out = html;
  out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escTitle}</title>`);
  out = out.replace(
    /<meta\b[^>]*\bname=["']description["'][^>]*>/i,
    `<meta name="description" content="${escDesc}" />`
  );
  out = out.replace(
    /<meta\b[^>]*\bproperty=["']og:site_name["'][^>]*>/i,
    `<meta property="og:site_name" content="${escPractice}" />`
  );
  out = out.replace(
    /<meta\b[^>]*\bproperty=["']og:title["'][^>]*>/i,
    `<meta property="og:title" content="${escTitle}" />`
  );
  out = out.replace(
    /<meta\b[^>]*\bproperty=["']og:description["'][^>]*>/i,
    `<meta property="og:description" content="${escDesc}" />`
  );
  out = out.replace(
    /<meta\b[^>]*\bname=["']theme-color["'][^>]*>/i,
    `<meta name="theme-color" content="${escTheme}" />`
  );
  out = out.replace(
    /<meta\b[^>]*\bname=["']apple-mobile-web-app-title["'][^>]*>/i,
    `<meta name="apple-mobile-web-app-title" content="${escShortTitle}" />`
  );

  return out;
}

export function buildDynamicManifest(settings: Settings, mode: 'public' | 'admin') {
  const practiceName = (settings.practiceName || '').trim() || 'My Practice';
  const tokens = buildTokenValues(settings);
  const suffix = interpolateSiteTokens(settings.siteContent?.pageTitleSuffix, tokens).trim();
  const themeColor = sanitizeHexColor(
    settings.accentColor,
    mode === 'admin' ? '#121816' : '#2f6b5c'
  );

  if (mode === 'admin') {
    return {
      name: `${practiceName} · Admin`,
      short_name: `${practiceName.slice(0, 12)} Admin`,
      description: `Practice management portal for ${practiceName}.`,
      theme_color: themeColor,
      background_color: '#121816',
      display: 'standalone',
      orientation: 'portrait-primary',
      start_url: '/adminme/',
      scope: '/adminme/',
      icons: [
        { src: '/adminme/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: '/adminme/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: '/adminme/pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        { src: '/adminme/apple-touch-icon.png', sizes: '180x180', type: 'image/png', purpose: 'any' },
      ],
    };
  }

  const description =
    interpolateSiteTokens(settings.siteContent?.metaDescription, tokens).trim() ||
    settings.bio.trim() ||
    practiceName;

  return {
    name: suffix ? `${practiceName} · ${suffix}` : practiceName,
    short_name: practiceName.slice(0, 24),
    description,
    theme_color: themeColor,
    background_color: '#fbfaf8',
    display: 'standalone',
    orientation: 'portrait-primary',
    start_url: '/',
    scope: '/',
    icons: [
      { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png', purpose: 'any' },
    ],
  };
}

function redactSensitiveUrl(url?: string): string {
  if (!url) return '';
  return url.replace(/(\/api\/m\/)([^/?]+)/g, '$1[REDACTED]');
}

function isAllowedOrigin(origin: string, hostHeader?: string): boolean {
  try {
    const parsed = new URL(origin);
    const baseOrigin = new URL(env.BASE_URL).origin;
    if (parsed.origin === baseOrigin) return true;
    if (hostHeader && parsed.host === hostHeader) return true;
    if (
      env.NODE_ENV !== 'production' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function buildApp() {
  const app = Fastify({
    logger: {
      serializers: {
        req(request) {
          return {
            method: request.method,
            url: redactSensitiveUrl(request.url),
            hostname: request.hostname,
            remoteAddress: request.ip,
          };
        },
      },
    },
    bodyLimit: 7 * 1024 * 1024, // 7MB ceiling for 5MB base64 uploads
  });

  await app.register(fastifyCookie, {
    secret: env.SESSION_SECRET,
    hook: 'onRequest',
  });

  await app.register(require('@fastify/multipart'), {
    limits: { fileSize: 5 * 1024 * 1024 }
  });

  // Security headers and origin enforcement on state-changing requests
  app.addHook('onRequest', async (req, reply) => {
    const method = req.method.toUpperCase();
    if (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE') {
      const origin = req.headers.origin;
      if (origin && !isAllowedOrigin(origin, req.headers.host)) {
        return reply.status(403).send({ error: 'Cross-origin request rejected' });
      }
    }
  });

  app.addHook('onSend', async (request, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    reply.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    reply.header('Content-Security-Policy', CONTENT_SECURITY_POLICY);
    if (env.NODE_ENV === 'production') {
      reply.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    const url = request.raw.url || '';
    if (url.includes('sw.js') || url.includes('registerSW.js') || url.includes('manifest.webmanifest')) {
      reply.header('Cache-Control', 'no-cache, no-store, must-revalidate');
    }
  });

  app.register(authRoutes);
  app.register(adminRoutes);
  app.register(publicRoutes);
  app.register(patientRoutes);

  // Version metadata route
  app.get('/api/version', async () => {
    return getAppVersionInfo();
  });

  // Health check route
  app.get('/health', async () => {
    const v = getAppVersionInfo();
    return {
      status: 'ok',
      version: v.version,
      commit: v.gitCommit,
      branch: v.gitBranch,
      timestamp: new Date().toISOString(),
    };
  });

  // Dynamic Web App Manifests from settings
  app.get('/manifest.webmanifest', async (_req, reply) => {
    const settings = await getSettings();
    reply.header('Cache-Control', 'no-cache, no-store, must-revalidate');
    reply.type('application/manifest+json; charset=utf-8');
    return JSON.stringify(buildDynamicManifest(settings, 'public'));
  });

  app.get('/adminme/manifest.webmanifest', async (_req, reply) => {
    const settings = await getSettings();
    reply.header('Cache-Control', 'no-cache, no-store, must-revalidate');
    reply.type('application/manifest+json; charset=utf-8');
    return JSON.stringify(buildDynamicManifest(settings, 'admin'));
  });

  // Dynamic HTML entrypoints (injects title, description, og tags, theme-color from settings)
  const findAdminIndex = () => {
    const candidates = [
      path.join(__dirname, '../admin/dist/index.html'),
      path.join(__dirname, 'admin/index.html'),
      path.join(__dirname, 'client/adminme/index.html'),
      path.join(__dirname, 'client/admin/index.html'),
      path.join(process.cwd(), 'admin/dist/index.html'),
    ];
    return candidates.find(p => fs.existsSync(p));
  };

  const findPublicIndex = () => {
    const candidates = [
      path.join(__dirname, '../public-app/dist/index.html'),
      path.join(__dirname, 'public/index.html'),
      path.join(__dirname, 'client/index.html'),
      path.join(process.cwd(), 'public-app/dist/index.html'),
    ];
    return candidates.find(p => fs.existsSync(p));
  };

  const sendDynamicIndex = async (reply: any, mode: 'public' | 'admin') => {
    const indexPath = mode === 'admin' ? findAdminIndex() : findPublicIndex();
    if (!indexPath || !fs.existsSync(indexPath)) {
      if (mode === 'admin') {
        return reply.status(503).send({
          error: 'Admin application not built. Run "npm run build --prefix admin" or access the admin dev server at http://localhost:5174/adminme/.',
        });
      }
      return reply.status(404).send({ error: 'Not Found' });
    }
    const rawHtml = fs.readFileSync(indexPath, 'utf8');
    const settings = await getSettings();
    const html = injectSettingsIntoHtml(rawHtml, settings, mode);
    reply.header('Cache-Control', 'no-cache, no-store, must-revalidate');
    reply.type('text/html; charset=utf-8');
    return reply.send(html);
  };

  app.get('/', async (_req, reply) => sendDynamicIndex(reply, 'public'));
  app.get('/index.html', async (_req, reply) => sendDynamicIndex(reply, 'public'));
  app.get('/adminme/', async (_req, reply) => sendDynamicIndex(reply, 'admin'));
  app.get('/adminme/index.html', async (_req, reply) => sendDynamicIndex(reply, 'admin'));

  // Serve public CMS uploads (receipt screenshots are stored separately in private-receipts/)
  const uploadsDir = getUploadsDir();
  app.register(require('@fastify/static'), {
    root: uploadsDir,
    prefix: '/uploads/',
    decorateReply: false,
    setHeaders: (res: any) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
    },
  });

  // 1. Serve admin app assets at obfuscated /adminme/ path (Must register before root / to prevent prefix shadowing)
  const adminDistCandidates = [
    path.join(__dirname, '../admin/dist'),
    path.join(__dirname, 'admin'),
    path.join(__dirname, 'client/adminme'),
    path.join(__dirname, 'client/admin'),
    path.join(process.cwd(), 'admin/dist'),
  ];
  const adminDist = adminDistCandidates.find(p => fs.existsSync(p));
  if (adminDist) {
    app.register(require('@fastify/static'), {
      root: adminDist,
      prefix: '/adminme/',
      index: false,
      decorateReply: false,
    });
  }

  // 2. Canonical trailing slash for /adminme; do not expose or redirect legacy /admin or /amdin
  app.get('/adminme', async (_req, reply) => {
    return reply.redirect('/adminme/');
  });
  app.get('/admin', async (_req, reply) => {
    return reply.status(404).send({ error: 'Not Found' });
  });
  app.get('/admin/*', async (_req, reply) => {
    return reply.status(404).send({ error: 'Not Found' });
  });
  app.get('/amdin', async (_req, reply) => {
    return reply.status(404).send({ error: 'Not Found' });
  });
  app.get('/amdin/*', async (_req, reply) => {
    return reply.status(404).send({ error: 'Not Found' });
  });

  // 3. Serve public app assets at root /
  const publicDistCandidates = [
    path.join(__dirname, '../public-app/dist'),
    path.join(__dirname, 'public'),
    path.join(__dirname, 'client'),
    path.join(process.cwd(), 'public-app/dist'),
  ];
  const publicDist = publicDistCandidates.find(p => fs.existsSync(p));
  if (publicDist) {
    app.register(require('@fastify/static'), {
      root: publicDist,
      index: false,
      prefix: '/',
    });
  }

  // SPA fallback for non-API routes
  app.setNotFoundHandler(async (req, reply) => {
    const url = req.raw.url || '';

    // Do not expose or fallback /admin or /amdin to the admin portal
    if (url === '/admin' || url.startsWith('/admin/') || url === '/amdin' || url.startsWith('/amdin/')) {
      return reply.status(404).send({ error: 'Not Found' });
    }

    if (url.startsWith('/adminme')) {
      return sendDynamicIndex(reply, 'admin');
    }

    if (!url.startsWith('/api') && !url.startsWith('/auth') && !url.startsWith('/uploads')) {
      return sendDynamicIndex(reply, 'public');
    }

    return reply.status(404).send({ error: 'Not Found' });
  });

  return app;
}
