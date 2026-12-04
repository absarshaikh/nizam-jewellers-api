const { MongoClient } = require('mongodb');
const fs = require('fs');
const path = require('path');
const { config } = require('./config');

const dbPath = path.join(__dirname, '..', 'data', 'db.json');

let client;
let db;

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
    throw new Error('Set MONGODB_URI in .env (MongoDB Atlas connection string).');
  }

  client = new MongoClient(config.mongoUri);
  await client.connect();
  db = client.db(config.mongoDb);

  await products().createIndex({ id: 1 }, { unique: true });
  await products().createIndex(
    { sku: 1 },
    { unique: true, collation: { locale: 'en', strength: 2 } }
  );
  await messages().createIndex({ createdAt: -1 });
  await whatsappImages().createIndex({ id: 1 }, { unique: true });
  await whatsappImages().createIndex({ createdAt: -1 });
  await whatsappRequests().createIndex({ id: 1 }, { unique: true });
  await whatsappRequests().createIndex({ createdAt: -1 });
  await whatsappRequests().createIndex({ status: 1 });

  await migrateFromJsonIfEmpty();
}

async function closeDb() {
  if (client) await client.close();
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