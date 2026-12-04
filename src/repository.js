const { HttpError } = require('./httpError');
const { connectDb, products, messages } = require('./db');

async function ensureDb() {
  await connectDb();
}

async function listProducts() {
  await ensureDb();
  return products().find({}).sort({ createdAt: -1 }).toArray();
}

async function listPublishedProducts() {
  await ensureDb();
  return products()
    .find({ published: { $ne: false } })
    .sort({ id: 1 })
    .toArray();
}

async function findProductById(id) {
  await ensureDb();
  return products().findOne({ id });
}

async function findProductBySku(sku) {
  await ensureDb();
  const code = String(sku || '').trim();
  if (!code) return null;
  return products().findOne({ sku: { $regex: new RegExp(`^${escapeRegex(code)}$`, 'i') } });
}

async function productIdExists(id) {
  await ensureDb();
  return (await products().countDocuments({ id })) > 0;
}

async function skuTaken(sku, excludeId) {
  await ensureDb();
  if (!sku) return false;
  const query = { sku: { $regex: new RegExp(`^${escapeRegex(sku)}$`, 'i') } };
  if (excludeId) query.id = { $ne: excludeId };
  return (await products().countDocuments(query)) > 0;
}

async function upsertProduct(product) {
  await ensureDb();
  await products().replaceOne({ id: product.id }, product, { upsert: true });
  return product;
}

async function insertProduct(product) {
  await ensureDb();
  try {
    await products().insertOne(product);
  } catch (error) {
    if (error.code === 11000) {
      if (error.keyPattern?.sku) throw new HttpError(400, `SKU "${product.sku}" is already in use.`);
      throw new HttpError(400, 'Product id is already in use.');
    }
    throw error;
  }
  return product;
}

async function replaceProduct(id, product) {
  await ensureDb();
  const result = await products().replaceOne({ id }, product);
  if (result.matchedCount === 0) throw new HttpError(404, 'Product not found');
  return product;
}

async function deleteProductById(id) {
  await ensureDb();
  const removed = await products().findOneAndDelete({ id });
  if (!removed) throw new HttpError(404, 'Product not found');
  return removed;
}

async function insertMessage(entry) {
  await ensureDb();
  await messages().insertOne(entry);
  return entry;
}

async function listMessages() {
  await ensureDb();
  return messages().find({}).sort({ createdAt: -1 }).toArray();
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = {
  listProducts,
  listPublishedProducts,
  findProductById,
  findProductBySku,
  productIdExists,
  skuTaken,
  upsertProduct,
  insertProduct,
  replaceProduct,
  deleteProductById,
  insertMessage,
  listMessages,
};