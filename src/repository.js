const { HttpError } = require('./httpError');
const { products, messages } = require('./db');

async function listProducts() {
  return products().find({}).sort({ createdAt: -1 }).toArray();
}

async function listPublishedProducts() {
  return products()
    .find({ published: { $ne: false } })
    .sort({ id: 1 })
    .toArray();
}

async function findProductById(id) {
  return products().findOne({ id });
}

async function productIdExists(id) {
  return (await products().countDocuments({ id })) > 0;
}

async function skuTaken(sku, excludeId) {
  if (!sku) return false;
  const query = { sku: { $regex: new RegExp(`^${escapeRegex(sku)}$`, 'i') } };
  if (excludeId) query.id = { $ne: excludeId };
  return (await products().countDocuments(query)) > 0;
}

async function upsertProduct(product) {
  await products().replaceOne({ id: product.id }, product, { upsert: true });
  return product;
}

async function insertProduct(product) {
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
  const result = await products().replaceOne({ id }, product);
  if (result.matchedCount === 0) throw new HttpError(404, 'Product not found');
  return product;
}

async function deleteProductById(id) {
  const removed = await products().findOneAndDelete({ id });
  if (!removed) throw new HttpError(404, 'Product not found');
  return removed;
}

async function insertMessage(entry) {
  await messages().insertOne(entry);
  return entry;
}

async function listMessages() {
  return messages().find({}).sort({ createdAt: -1 }).toArray();
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = {
  listProducts,
  listPublishedProducts,
  findProductById,
  productIdExists,
  skuTaken,
  upsertProduct,
  insertProduct,
  replaceProduct,
  deleteProductById,
  insertMessage,
  listMessages,
};