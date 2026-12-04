const serverless = require('serverless-http');
const { createApp } = require('../src/expressApp');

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