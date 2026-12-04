const serverless = require('serverless-http');
const { config } = require('../src/config');
const { connectDb } = require('../src/db');
const { createApp } = require('../src/app');

let handler;

module.exports = async (req, res) => {
  try {
    if (!handler) {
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
      if (config.mongoUri) {
        try {
          await connectDb();
        } catch (error) {
          console.error('MongoDB connect on cold start failed:', error.message);
        }
      }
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