const express = require('express');
const cors = require('cors');
const { config } = require('./config');
const { uploadsDir } = require('./middleware/upload');
const publicRoutes = require('./routes/public');
const adminRoutes = require('./routes/admin');
const panelRoutes = require('./routes/panel');
const whatsappRoutes = require('./routes/whatsapp');
const whatsappRequestRoutes = require('./routes/whatsapp-request');
const { runHealthChecks } = require('./health');
const { connectDb } = require('./db');
const { requestLogger } = require('./middleware/requestLogger');

function skipsDatabase(req) {
  const path = req.path || '';
  const url = req.originalUrl || '';
  if (path === '/' || path === '/favicon.ico') return true;
  if (path.includes('health/live') || url.includes('health/live')) return true;
  return false;
}

function liveProbe(_req, res) {
  const { config, mongoEnvDiagnostics } = require('./config');
  res.json({
    ok: true,
    alive: true,
    service: 'nizam-jewellers-api',
    env: {
      vercel: Boolean(process.env.VERCEL),
      mongodbUriSet: Boolean(config.mongoUri),
      cloudinarySet: Boolean(config.cloudinaryUrl),
      publicUrlSet: Boolean(config.publicUrl),
      mongoKeysPresent: mongoEnvDiagnostics(),
    },
  });
}

function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  const origin =
    config.corsOrigin === '*'
      ? true
      : config.corsOrigin.split(',').map((item) => item.trim()).filter(Boolean);

  app.use(
    cors({
      origin,
      allowedHeaders: ['Content-Type', 'Authorization', 'x-admin-pin'],
    })
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(requestLogger({ enabled: config.requestLogEnabled }));
  app.use('/uploads', express.static(uploadsDir, { maxAge: '7d' }));

  app.get('/health/live', liveProbe);
  app.get('/api/health/live', liveProbe);

  app.get('/', (_req, res) => {
    res.json({
      name: 'Nizam Jewellers API',
      health: 'GET /api/health',
      website: {
        catalog: 'GET /api/catalog',
        contact: 'POST /api/contact',
      },
      websiteAdmin: {
        login: 'POST /api/admin/login',
        products: '/api/admin/products',
      },
      adminPanel: {
        catalog: '/catalog',
      },
      whatsapp: {
        request: 'POST /api/whatsapp/request',
        upload: 'POST /api/whatsapp/images',
        list: 'GET /api/whatsapp/images',
      },
    });
  });

  app.use(async (req, res, next) => {
    if (skipsDatabase(req)) {
      next();
      return;
    }
    try {
      await connectDb();
      next();
    } catch (error) {
      if (!error.status) error.status = 503;
      next(error);
    }
  });

  app.get('/health', async (_req, res, next) => {
    try {
      const report = await runHealthChecks();
      res.status(report.ok ? 200 : 503).json(report);
    } catch (error) {
      next(error);
    }
  });

  app.use('/api/admin', adminRoutes);
  app.use('/api/whatsapp', whatsappRequestRoutes);
  app.use('/api/whatsapp', whatsappRoutes);
  app.use('/api', publicRoutes);
  app.use('/catalog', panelRoutes);

  app.use((req, res) => {
    res.status(404).json({ error: `No route for ${req.method} ${req.path}` });
  });

  app.use((err, _req, res, _next) => {
    if (err.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Request body is not valid JSON' });
      return;
    }
    if (err.code === 'LIMIT_FILE_SIZE') {
      res.status(400).json({ error: 'Each image must be 5 MB or smaller' });
      return;
    }
    if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
      res.status(400).json({ error: 'Too many images in one upload' });
      return;
    }
    const status = err.status || 500;
    if (status >= 500) {
      console.error(
        JSON.stringify({
          level: 'error',
          time: new Date().toISOString(),
          message: err.message || 'Unhandled error',
          status,
          path: _req.originalUrl || _req.path,
          method: _req.method,
        })
      );
    }
    const body = {
      error: status >= 500 && status !== 503 ? 'Something went wrong' : err.message || 'Request failed',
    };
    if (status === 503 && err.message) {
      body.hint =
        'Check Vercel env MONGODB_URI, Atlas Network Access (0.0.0.0/0), and URL-encode special characters in the password.';
    }
    res.status(status).json(body);
  });

  return app;
}

module.exports = { createApp };