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

export async function buildApp() {
  const app = Fastify({
    logger: true,
    bodyLimit: 15 * 1024 * 1024, // 15MB limit to allow receipt screenshots and base64 payloads
  });

  await app.register(fastifyCookie, {
    secret: env.SESSION_SECRET,
    hook: 'onRequest',
  });

  await app.register(require('@fastify/multipart'), {
    limits: { fileSize: 5 * 1024 * 1024 }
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

  // Serve uploads
  const uploadsDir = getUploadsDir();
  app.register(require('@fastify/static'), {
    root: uploadsDir,
    prefix: '/uploads/',
    decorateReply: false,
  });

  // Never cache Service Worker registration scripts
  app.addHook('onSend', async (request, reply) => {
    const url = request.raw.url || '';
    if (url.includes('sw.js') || url.includes('registerSW.js') || url.includes('manifest.webmanifest')) {
      reply.header('Cache-Control', 'no-cache, no-store, must-revalidate');
    }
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
