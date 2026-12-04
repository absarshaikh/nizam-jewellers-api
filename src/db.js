const { MongoClient } = require('mongodb');
const fs = require('fs');
const path = require('path');
const { config } = require('./config');

const dbPath = path.join(__dirname, '..', 'data', 'db.json');

let client;
let db;
let connectPromise;

const mongoClientOptions = {
  serverSelectionTimeoutMS: 8000,
  connectTimeoutMS: 8000,
};

function products() {
  return db.collection('products');
}

function messages() {
  return db.collection('messages');
}

function whatsappImages() {
  return db.collection('whatsapp_images');
}

function whatsappRequests() {
  return db.collection('whatsapp_requests');
}

function isDbConnected() {
  return Boolean(db);
}

async function pingDb() {
  if (!db) await connectDb();
  await db.command({ ping: 1 });
}

async function connectDb() {
  if (db) return;

  if (!config.mongoUri) {
    throw new Error(
      process.env.VERCEL
        ? 'MONGODB_URI is empty on Vercel. Add it under Project → Settings → Environment Variables for Production, then Redeploy (local .env is not uploaded).'
        : 'Set MONGODB_URI in .env (MongoDB Atlas connection string).'
    );
  }

  if (!connectPromise) {
    connectPromise = openConnection().finally(() => {
      connectPromise = undefined;
    });
  }
  await connectPromise;
}

async function openConnection() {
  client = new MongoClient(config.mongoUri, mongoClientOptions);
  await client.connect();
  db = client.db(config.mongoDb);
  await ensureIndexes();
  await migrateFromJsonIfEmpty();
}

async function ensureIndexes() {
  try {
    await Promise.all([
      products().createIndex({ id: 1 }, { unique: true }),
      products().createIndex(
        { sku: 1 },
        { unique: true, collation: { locale: 'en', strength: 2 } }
      ),
      messages().createIndex({ createdAt: -1 }),
      whatsappImages().createIndex({ id: 1 }, { unique: true }),
      whatsappImages().createIndex({ createdAt: -1 }),
      whatsappRequests().createIndex({ id: 1 }, { unique: true }),
      whatsappRequests().createIndex({ createdAt: -1 }),
      whatsappRequests().createIndex({ status: 1 }),
    ]);
  } catch (error) {
    console.error('MongoDB index setup warning:', error.message);
  }
}

async function closeDb() {
  if (client) {
    await client.close();
    client = undefined;
    db = undefined;
  }
}

async function migrateFromJsonIfEmpty() {
  const count = await products().countDocuments();
  if (count > 0 || !fs.existsSync(dbPath)) return;

  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
  } catch {
    return;
  }

  const rows = Array.isArray(parsed.products) ? parsed.products : [];
  const msgs = Array.isArray(parsed.messages) ? parsed.messages : [];
  if (rows.length) await products().insertMany(rows, { ordered: false }).catch(() => {});
  if (msgs.length) await messages().insertMany(msgs, { ordered: false }).catch(() => {});

  if (rows.length || msgs.length) {
    console.log(`Imported ${rows.length} products and ${msgs.length} messages from data/db.json`);
  }
}

module.exports = {
  connectDb,
  closeDb,
  isDbConnected,
  pingDb,
  products,
  messages,
  whatsappImages,
  whatsappRequests,
};