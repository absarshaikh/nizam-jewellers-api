const { config } = require('./config');
const { connectDb, isDbConnected, pingDb } = require('./db');
const { checkCloudinaryConnection } = require('./cloudinary');

const CHECK_TIMEOUT_MS = 9000;

async function runHealthChecks() {
  const [mongodb, cloudinary] = await Promise.all([
    withTimeout(checkMongo(), CHECK_TIMEOUT_MS, 'MongoDB'),
    withTimeout(checkCloudinaryConnection(), CHECK_TIMEOUT_MS, 'Cloudinary'),
  ]);
  const checks = { mongodb, cloudinary };

  const env = {
    publicUrl: Boolean(config.publicUrl),
    imageStorage: config.imageStorage,
    nodeEnv: process.env.NODE_ENV || 'production',
    vercel: Boolean(process.env.VERCEL),
  };

  const imagesOk =
    checks.cloudinary.ok ||
    (config.imageStorage === 'local' && !process.env.VERCEL);
  const ok = checks.mongodb.ok && imagesOk;

  return {
    ok,
    service: 'nizam-jewellers-api',
    env,
    checks,
  };
}

async function checkMongo() {
  if (!config.mongoUri) {
    return {
      configured: false,
      connected: false,
      ok: false,
      error: 'MONGODB_URI is not set (Vercel → Settings → Environment Variables).',
    };
  }

  try {
    if (!isDbConnected()) await connectDb();
    await pingDb();
    return {
      configured: true,
      connected: true,
      ok: true,
      database: config.mongoDb,
    };
  } catch (error) {
    return {
      configured: true,
      connected: false,
      ok: false,
      database: config.mongoDb,
      error: error.message || 'Could not connect to MongoDB Atlas',
    };
  }
}

function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      setTimeout(() => reject(new Error(`${label} check timed out (${ms}ms)`)), ms);
    }),
  ]).catch((error) => ({
    configured: label === 'MongoDB' ? Boolean(require('./config').config.mongoUri) : true,
    ok: false,
    error: error.message,
  }));
}

module.exports = { runHealthChecks };