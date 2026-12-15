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

  // 1. Serve admin app at obfuscated /adminme/ path (Must register before root / to prevent prefix shadowing)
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
      decorateReply: false,
    });
  }

  // 2. Canonical trailing slash for /adminme; do not expose or redirect legacy /admin or /amdin
  app.get('/adminme', async (req, reply) => {
    return reply.redirect('/adminme/');
  });
  app.get('/admin', async (req, reply) => {
    return reply.status(404).send({ error: 'Not Found' });
  });
  app.get('/admin/*', async (req, reply) => {
    return reply.status(404).send({ error: 'Not Found' });
  });
  app.get('/amdin', async (req, reply) => {
    return reply.status(404).send({ error: 'Not Found' });
  });
  app.get('/amdin/*', async (req, reply) => {
    return reply.status(404).send({ error: 'Not Found' });
  });

  // 3. Serve public app at root /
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
      const adminIndexCandidates = [
        path.join(__dirname, '../admin/dist/index.html'),
        path.join(__dirname, 'admin/index.html'),
        path.join(__dirname, 'client/adminme/index.html'),
        path.join(__dirname, 'client/admin/index.html'),
        path.join(process.cwd(), 'admin/dist/index.html'),
      ];
      const adminIndex = adminIndexCandidates.find(p => fs.existsSync(p));
      if (adminIndex && fs.existsSync(adminIndex)) {
        reply.type('text/html');
        return fs.createReadStream(adminIndex);
      }
      return reply.status(503).send({
        error: 'Admin application not built. Run "npm run build --prefix admin" or access the admin dev server at http://localhost:5174/adminme/.'
      });
    }

    if (!url.startsWith('/api') && !url.startsWith('/auth') && !url.startsWith('/uploads')) {
      const publicIndexCandidates = [
        path.join(__dirname, '../public-app/dist/index.html'),
        path.join(__dirname, 'public/index.html'),
        path.join(__dirname, 'client/index.html'),
        path.join(process.cwd(), 'public-app/dist/index.html'),
      ];
      const publicIndex = publicIndexCandidates.find(p => fs.existsSync(p));
      if (publicIndex && fs.existsSync(publicIndex)) {
        reply.type('text/html');
        return fs.createReadStream(publicIndex);
      }
    }

    return reply.status(404).send({ error: 'Not Found' });
  });

  return app;
}
