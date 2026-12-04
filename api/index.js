const serverless = require('serverless-http');
const { connectDb } = require('../src/db');
const { createApp } = require('../src/app');

let handler;

module.exports = async (req, res) => {
  if (!handler) {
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
};