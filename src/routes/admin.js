const express = require('express');
const { config } = require('../config');
const {
  listProducts,
  findProductById,
  insertProduct,
  replaceProduct,
  deleteProductById,
  listMessages,
} = require('../repository');
const { requireAdmin, signAdminToken, verifyPassword } = require('../middleware/auth');
const { removeMedia } = require('../cloudinary');
const { productImages, discardUploaded } = require('../middleware/upload');
const { HttpError } = require('../httpError');
const { asString } = require('../utils');
const {
  presentSiteProduct,
  productFromWebsite,
  mediaUrls,
} = require('../catalog');

const router = express.Router();
const loginAttempts = new Map();

router.post('/login', (req, res) => {
  const ip = req.ip || 'unknown';
  if (isRateLimited(ip)) {
    throw new HttpError(429, 'Too many login attempts. Try again in a few minutes.');
  }

  const email = asString(req.body?.email, 120).toLowerCase();
  const password = String(req.body?.password || '');
  if (email !== config.adminEmail || !verifyPassword(password)) {
    throw new HttpError(401, 'Invalid email or password');
  }

  loginAttempts.delete(ip);
  res.json({ token: signAdminToken(), email: config.adminEmail });
});

router.use(requireAdmin);

router.get('/me', (req, res) => {
  res.json({ email: req.admin.email });
});

router.get('/products', async (req, res, next) => {
  try {
    const products = (await listProducts()).map((item) => presentSiteProduct(item, req));
    res.json(products);
  } catch (error) {
    next(error);
  }
});

router.get('/products/:id', async (req, res, next) => {
  try {
    const product = await findProductById(req.params.id);
    if (!product) throw new HttpError(404, 'Product not found');
    res.json(presentSiteProduct(product, req));
  } catch (error) {
    next(error);
  }
});

router.post('/products', acceptImages(async (req, res) => {
  const product = await productFromWebsite(req.body || {}, req.files, null);
  await insertProduct(product);
  res.status(201).json(presentSiteProduct(product, req));
}));

router.put('/products/:id', acceptImages(async (req, res) => {
  const previous = await findProductById(req.params.id);
  if (!previous) throw new HttpError(404, 'Product not found');
  const product = await productFromWebsite(req.body || {}, req.files, previous);
  await replaceProduct(req.params.id, product);
  await dropUnused(previous, product);
  res.json(presentSiteProduct(product, req));
}));

router.delete('/products/:id', async (req, res, next) => {
  try {
    const removed = await deleteProductById(req.params.id);
    for (const image of new Set(mediaUrls(removed))) await removeMedia(image);
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

router.get('/messages', async (_req, res, next) => {
  try {
    res.json(await listMessages());
  } catch (error) {
    next(error);
  }
});

router.get('/whatsapp/requests', async (req, res, next) => {
  try {
    const { presentWhatsAppRequest } = require('../whatsapp');
    const { whatsappRequests } = require('../db');
    const status = asString(req.query.status, 20);
    const query = status ? { status } : {};
    const rows = await whatsappRequests()
      .find(query)
      .sort({ createdAt: -1 })
      .limit(100)
      .toArray();
    res.json({ data: rows.map((row) => presentWhatsAppRequest(row)) });
  } catch (error) {
    next(error);
  }
});

router.patch('/whatsapp/requests/:id', async (req, res, next) => {
  try {
    const { presentWhatsAppRequest } = require('../whatsapp');
    const { whatsappRequests } = require('../db');
    const status = asString(req.body?.status, 20);
    if (!['new', 'read', 'closed'].includes(status)) {
      throw new HttpError(400, 'status must be new, read, or closed');
    }
    const result = await whatsappRequests().findOneAndUpdate(
      { id: req.params.id },
      { $set: { status, updatedAt: new Date().toISOString() } },
      { returnDocument: 'after' }
    );
    if (!result) throw new HttpError(404, 'Request not found');
    res.json({ data: presentWhatsAppRequest(result) });
  } catch (error) {
    next(error);
  }
});

function acceptImages(handler) {
  return (req, res, next) => {
    productImages(req, res, (error) => {
      if (error) {
        next(error);
        return;
      }
      Promise.resolve()
        .then(() => handler(req, res, next))
        .catch((err) => {
          discardUploaded(req.files);
          next(err);
        });
    });
  };
}

async function dropUnused(previous, next) {
  const keep = new Set(mediaUrls(next));
  for (const image of new Set(mediaUrls(previous))) {
    if (!keep.has(image)) await removeMedia(image);
  }
}

function isRateLimited(ip) {
  const now = Date.now();
  const current = loginAttempts.get(ip);
  if (!current || now > current.reset) {
    loginAttempts.set(ip, { count: 1, reset: now + 15 * 60 * 1000 });
    return false;
  }
  current.count += 1;
  return current.count > 8;
}

module.exports = router;