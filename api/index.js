/**
 * Vercel serverless entry — must export the Express app (no app.listen).
 * @see https://vercel.com/docs/frameworks/backend/express
 */
const { createApp } = require('../src/expressApp');

module.exports = createApp();