const serverless = require('serverless-http');
const { config } = require('../src/config');
const { connectDb } = require('../src/db');
const { createApp } = require('../src/app');

let handler;

module.exports = async (req, res) => {
  try {
    if (!handler) {
      if (!config.mongoUri) {
        res.status(503).json({
          ok: false,
          error: 'MONGODB_URI is not set. Add it in Vercel → Project → Settings → Environment Variables.',
        });
        return;
      }
      await connectDb();
      const app = createApp();
      handler = serverless(app, {
        binary: [
          'image/jpeg',
          'image/png',
          'image/webp',
          'image/gif',
          'multipart/form-data',
          'application/octet-stream',
        ],
      });
    }
    return handler(req, res);
  } catch (error) {
    console.error('API bootstrap failed:', error);
    res.status(500).json({
      ok: false,
      error: 'API failed to start. Check Vercel function logs (MongoDB Atlas access, env vars).',
      detail: error.message,
    });
  }
};