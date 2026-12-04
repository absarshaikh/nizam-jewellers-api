const express = require('express');
const { whatsappImages, discardUploaded } = require('../middleware/upload');
const {
  ensurePublicImageUrl,
  uploadWhatsAppImage,
} = require('../cloudinary');
const { whatsappRequests } = require('../db');
const { HttpError } = require('../httpError');
const { presentWhatsAppRequest } = require('../whatsapp');
const { asString, newId, nowIso } = require('../utils');

const router = express.Router();

router.post('/request', (req, res, next) => {
  whatsappImages(req, res, (error) => {
    if (error) {
      next(error);
      return;
    }
    Promise.resolve()
      .then(async () => {
        const body = req.body || {};
        const type = asString(body.type, 40) || 'product_inquiry';
        if (!['product_inquiry', 'custom_design'].includes(type)) {
          throw new HttpError(400, 'type must be product_inquiry or custom_design');
        }

        const id = newId();
        const files = collectFiles(req.files);
        let imageUrl = '';
        let imageFileName = '';
        const sourceImageUrl = asString(body.imageUrl, 800);

        if (files.length > 0) {
          const file = files[0];
          const uploaded = await uploadWhatsAppImage(file);
          imageUrl = uploaded.url;
          imageFileName = file.originalname || '';
        } else if (sourceImageUrl) {
          imageUrl = await ensurePublicImageUrl(sourceImageUrl, 'nizam-jewellers/whatsapp-requests');
        }

        let row;
        if (type === 'custom_design') {
          row = buildCustomDesignRow(body, { id, imageUrl, imageFileName, sourceImageUrl });
        } else {
          row = buildProductInquiryRow(body, { id, imageUrl, imageFileName, sourceImageUrl });
        }

        await whatsappRequests().insertOne(row);
        const presented = presentWhatsAppRequest(row);
        res.status(201).json({
          data: {
            id: presented.id,
            imageUrl: presented.imageUrl,
            message: presented.message,
            whatsappShareUrl: presented.whatsappShareUrl,
          },
        });
      })
      .catch((err) => {
        discardUploaded(req.files);
        next(err);
      });
  });
});

function collectFiles(fileMap) {
  const list = [];
  if (fileMap?.image) list.push(...fileMap.image);
  if (fileMap?.images) list.push(...fileMap.images);
  return list;
}

function buildProductInquiryRow(body, media) {
  const phone = normalizePhone(body.phone);
  return {
    id: media.id,
    type: 'product_inquiry',
    name: asString(body.name, 120),
    phone,
    email: asString(body.email, 120),
    productId: asString(body.productId, 80),
    productName: asString(body.productName, 120),
    sku: asString(body.sku, 40),
    category: asString(body.category, 80),
    color: asString(body.color, 40),
    purity: asString(body.purity, 20),
    diamondType: asString(body.diamondType, 40),
    ringSize: asString(body.ringSize || body.size, 20),
    description: asString(body.description, 5000),
    productUrl: asString(body.productUrl, 500),
    imageUrl: media.imageUrl,
    imageFileName: media.imageFileName,
    sourceImageUrl: media.sourceImageUrl,
    status: 'new',
    createdAt: nowIso(),
  };
}

function buildCustomDesignRow(body, media) {
  const phone = normalizePhone(body.phone);
  const name = asString(body.name || body.fullName, 120);
  if (!name) throw new HttpError(400, 'Name is required');
  if (typeNeedsPhone(body) && !phone) {
    throw new HttpError(400, 'A valid phone number is required');
  }

  return {
    id: media.id,
    type: 'custom_design',
    name,
    phone: phone ? `+91 ${phone}` : '',
    email: asString(body.email, 120),
    pieceType: asString(body.pieceType, 40),
    metal: asString(body.metal, 40),
    purity: asString(body.purity, 20),
    diamondType: asString(body.diamondType, 40),
    budget: asString(body.budget, 60),
    occasion: asString(body.occasion, 40),
    timeline: asString(body.timeline, 40),
    sizeNotes: asString(body.sizeNotes, 300),
    description: asString(body.description, 5000),
    imageUrl: media.imageUrl,
    imageFileName: media.imageFileName,
    sourceImageUrl: media.sourceImageUrl,
    status: 'new',
    createdAt: nowIso(),
  };
}

function typeNeedsPhone() {
  return true;
}

function normalizePhone(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 10) return digits;
  return '';
}

module.exports = router;