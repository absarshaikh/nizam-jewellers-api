const express = require('express');
const {
  deleteProductById,
  findProductById,
  insertProduct,
  listProducts,
  replaceProduct,
} = require('../repository');
const { requireAdmin } = require('../middleware/auth');
const { removeMedia } = require('../cloudinary');
const { productImages, bulkCatalogUpload, discardUploaded } = require('../middleware/upload');
const { runBulkCatalogImport } = require('../bulkCatalog');
const { HttpError } = require('../httpError');
const { asBool } = require('../utils');
const { presentPanelItem, productFromPanel, productFromPanelUpdate, mediaUrls } = require('../catalog');

const router = express.Router();

router.use(requireAdmin);

router.get('/', async (req, res, next) => {
  try {
    const items = (await listProducts()).map((item) => presentPanelItem(item, req));
    res.json(items);
  } catch (error) {
    next(error);
  }
});

router.post('/bulk', (req, res, next) => {
  bulkCatalogUpload(req, res, (error) => {
    if (error) {
      next(error);
      return;
    }
    Promise.resolve()
      .then(async () => {
        const docxFile = req.files?.docx?.[0];
        const zipFile = req.files?.archive?.[0];
        const imageFiles = req.files?.images || [];
        const result = await runBulkCatalogImport({
          docxFile,
          zipFile,
          imageFiles,
          body: req.body || {},
        });
        res.json(result);
      })
      .catch((err) => {
        discardUploaded(req.files);
        next(err);
      });
  });
});

router.post('/', (req, res, next) => {
  productImages(req, res, (error) => {
    if (error) {
      next(error);
      return;
    }
    Promise.resolve()
      .then(async () => {
        const product = await productFromPanel(req.body || {}, req.files);
        await insertProduct(product);
        res.status(201).json(presentPanelItem(product, req));
      })
      .catch((err) => {
        discardUploaded(req.files);
        next(err);
      });
  });
});

router.put('/:id', (req, res, next) => {
  productImages(req, res, (error) => {
    if (error) {
      next(error);
      return;
    }
    Promise.resolve()
      .then(async () => {
        const existing = await findProductById(req.params.id);
        if (!existing) throw new HttpError(404, 'Product not found');
        const previous = { ...existing };
        const product = await productFromPanelUpdate(req.body || {}, req.files, existing);
        await replaceProduct(req.params.id, product);
        for (const image of new Set(mediaUrls(previous))) {
          if (!new Set(mediaUrls(product)).has(image)) await removeMedia(image);
        }
        res.json(presentPanelItem(product, req));
      })
      .catch((err) => {
        discardUploaded(req.files);
        next(err);
      });
  });
});

router.patch('/:id', async (req, res, next) => {
  try {
    const existing = await findProductById(req.params.id);
    if (!existing) throw new HttpError(404, 'Product not found');

    const body = req.body || {};
    const hasPublished = body.published !== undefined;
    const hasFeatured = body.featured !== undefined;
    if (!hasPublished && !hasFeatured) {
      throw new HttpError(400, 'Send published and/or featured to update.');
    }

    const product = {
      ...existing,
      published: hasPublished ? asBool(body.published, true) : existing.published !== false,
      featured: hasFeatured ? asBool(body.featured, false) : Boolean(existing.featured),
      updatedAt: new Date().toISOString(),
    };
    await replaceProduct(req.params.id, product);
    res.json(presentPanelItem(product, req));
  } catch (error) {
    next(error);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const removed = await deleteProductById(req.params.id);
    for (const image of new Set(mediaUrls(removed))) await removeMedia(image);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

module.exports = router;