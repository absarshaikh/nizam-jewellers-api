const express = require('express');
const { deleteProductById, insertProduct, listProducts } = require('../repository');
const { requireAdmin } = require('../middleware/auth');
const { removeMedia } = require('../cloudinary');
const { productImages, discardUploaded } = require('../middleware/upload');
const { presentPanelItem, productFromPanel, mediaUrls } = require('../catalog');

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