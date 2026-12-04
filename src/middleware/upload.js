const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { randomUUID } = require('crypto');
const { config } = require('../config');

const uploadsDir = process.env.VERCEL
  ? path.join(require('os').tmpdir(), 'nizam-uploads')
  : path.join(__dirname, '..', '..', 'uploads');
const allowedExt = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']);
const allowedMime = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = allowedExt.has(ext) ? ext : '.jpg';
    cb(null, `${Date.now()}-${randomUUID()}${safeExt}`);
  },
});

function fileFilter(_req, file, cb) {
  if (!allowedMime.has(file.mimetype)) {
    const error = new Error('Only JPG, PNG, WEBP, and GIF images are allowed');
    error.status = 400;
    cb(error);
    return;
  }
  cb(null, true);
}

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: Math.max(config.maxImageBytes, 80 * 1024 * 1024), files: 420 },
});

const PANEL_METALS = ['gold', 'wtgold', 'rsgold'];
const PANEL_ANGLES = ['pres', 'side', 'top'];

const productImageFields = [
  { name: 'image', maxCount: 1 },
  { name: 'view_pres', maxCount: 1 },
  { name: 'view_side', maxCount: 1 },
  { name: 'view_top', maxCount: 1 },
  { name: 'gold', maxCount: 1 },
  { name: 'wtgold', maxCount: 1 },
  { name: 'rsgold', maxCount: 1 },
  { name: 'additionalImages', maxCount: 7 },
];
for (const metal of PANEL_METALS) {
  for (const angle of PANEL_ANGLES) {
    productImageFields.push({ name: `view_${metal}_${angle}`, maxCount: 1 });
  }
}

const productImages = upload.fields(productImageFields);

const bulkCatalogUpload = upload.fields([
  { name: 'docx', maxCount: 1 },
  { name: 'archive', maxCount: 1 },
  { name: 'images', maxCount: 400 },
]);

const whatsappImages = upload.fields([
  { name: 'image', maxCount: 1 },
  { name: 'images', maxCount: 8 },
]);

function removeUpload(urlPath) {
  if (!urlPath || !String(urlPath).startsWith('/uploads/')) return;
  const filePath = path.join(uploadsDir, path.basename(urlPath));
  fs.unlink(filePath, () => {});
}

const { discardTempFiles } = require('../cloudinary');

module.exports = {
  uploadsDir,
  productImages,
  bulkCatalogUpload,
  whatsappImages,
  removeUpload,
  discardUploaded: discardTempFiles,
};
