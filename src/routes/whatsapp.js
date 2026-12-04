const express = require('express');
const { requireAdmin } = require('../middleware/auth');
const { whatsappImages, discardUploaded } = require('../middleware/upload');
const { uploadWhatsAppImage, removeMedia } = require('../cloudinary');
const { HttpError } = require('../httpError');
const { asString, newId, nowIso } = require('../utils');
const { presentWhatsAppImage } = require('../whatsapp');
const { whatsappImages: whatsappCollection } = require('../db');

const router = express.Router();

router.use(requireAdmin);

router.get('/images', async (req, res, next) => {
  try {
    const limit = Math.min(Number(req.query.limit) || 50, 100);
    const rows = await whatsappCollection()
      .find({})
      .sort({ createdAt: -1 })
      .limit(limit)
      .toArray();
    res.json({ data: rows.map((row) => presentWhatsAppImage(row, req)) });
  } catch (error) {
    next(error);
  }
});

router.get('/images/:id', async (req, res, next) => {
  try {
    const row = await whatsappCollection().findOne({ id: req.params.id });
    if (!row) throw new HttpError(404, 'Image not found');
    res.json({ data: presentWhatsAppImage(row, req) });
  } catch (error) {
    next(error);
  }
});

router.post('/images', (req, res, next) => {
  whatsappImages(req, res, (error) => {
    if (error) {
      next(error);
      return;
    }
    Promise.resolve()
      .then(async () => {
        const files = collectFiles(req.files);
        if (!files.length) throw new HttpError(400, 'Send an image file (field image or images).');

        const title = asString(req.body?.title, 120);
        const caption = asString(req.body?.caption, 500);

        const created = [];
        for (const file of files) {
          const uploaded = await uploadWhatsAppImage(file);
          const row = {
            id: newId(),
            title,
            caption: caption || title,
            url: uploaded.url,
            publicId: uploaded.publicId,
            width: uploaded.width,
            height: uploaded.height,
            bytes: uploaded.bytes,
            format: uploaded.format,
            fileName: file.originalname || '',
            mimeType: file.mimetype || '',
            createdAt: nowIso(),
          };
          await whatsappCollection().insertOne(row);
          created.push(presentWhatsAppImage(row, req));
        }

        res.status(201).json({
          data: created,
          count: created.length,
        });
      })
      .catch((err) => {
        discardUploaded(req.files);
        next(err);
      });
  });
});

router.delete('/images/:id', async (req, res, next) => {
  try {
    const removed = await whatsappCollection().findOneAndDelete({ id: req.params.id });
    if (!removed) throw new HttpError(404, 'Image not found');
    await removeMedia(removed.url);
    res.json({ data: { id: removed.id, deleted: true } });
  } catch (error) {
    next(error);
  }
});

function collectFiles(fileMap) {
  const list = [];
  if (fileMap?.image) list.push(...fileMap.image);
  if (fileMap?.images) list.push(...fileMap.images);
  return list;
}

module.exports = router;