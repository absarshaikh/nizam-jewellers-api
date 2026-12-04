const { config } = require('./config');
const { connectDb, isDbConnected, pingDb } = require('./db');
const { checkCloudinaryConnection } = require('./cloudinary');

async function runHealthChecks() {
  const checks = {
    mongodb: await checkMongo(),
    cloudinary: await checkCloudinaryConnection(),
  };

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

module.exports = { runHealthChecks };