const fs = require('fs');
const path = require('path');
const cloudinary = require('cloudinary').v2;
const { config } = require('./config');
const { HttpError } = require('./httpError');

const uploadsDir = process.env.VERCEL
  ? path.join(require('os').tmpdir(), 'nizam-uploads')
  : path.join(__dirname, '..', 'uploads');

function isConfigured() {
  return Boolean(config.cloudinaryUrl);
}

function ensureConfigured() {
  if (!isConfigured()) {
    throw new Error('Set CLOUDINARY_URL in .env to upload images.');
  }
}

if (isConfigured()) {
  cloudinary.config();
}

function localImagePath(file) {
  return `/uploads/${file.filename}`;
}

async function uploadWhatsAppImage(file) {
  if (config.imageStorage === 'local') {
    return {
      url: localImagePath(file),
      publicId: '',
      width: null,
      height: null,
      bytes: file.size || null,
      format: path.extname(file.originalname || '').slice(1) || 'jpg',
    };
  }

  ensureConfigured();
  try {
    const result = await cloudinary.uploader.upload(file.path, {
      folder: 'nizam-jewellers/whatsapp',
      resource_type: 'image',
      use_filename: true,
      unique_filename: true,
      transformation: [{ quality: 'auto:good', fetch_format: 'jpg', width: 1600, crop: 'limit' }],
    });
    unlinkTemp(file.path);
    return {
      url: result.secure_url,
      publicId: result.public_id,
      width: result.width,
      height: result.height,
      bytes: result.bytes,
      format: result.format,
    };
  } catch (error) {
    unlinkTemp(file.path);
    if (error.http_code === 401) {
      throw new HttpError(
        502,
        'Cloudinary rejected the upload. Check API Key and API Secret in CLOUDINARY_URL (.env).'
      );
    }
    throw new HttpError(502, error.message || 'Could not upload image to Cloudinary');
  }
}

async function ensurePublicImageUrl(source, folder = 'nizam-jewellers/whatsapp-requests') {
  const text = String(source || '').trim();
  if (!text) return '';

  if (isCloudinaryUrl(text)) return text;

  if (config.imageStorage === 'local') {
    return text.startsWith('http') ? text : text;
  }

  ensureConfigured();
  if (!/^https?:\/\//i.test(text)) {
    throw new HttpError(400, 'Image URL must be absolute https when no file is uploaded.');
  }

  try {
    const result = await cloudinary.uploader.upload(text, {
      folder,
      resource_type: 'image',
    });
    return result.secure_url;
  } catch (error) {
    throw new HttpError(502, error.message || 'Could not upload image to Cloudinary');
  }
}

async function uploadFilePath(filePath, productKey) {
  const name = path.basename(filePath);
  if (config.imageStorage === 'local') {
    const dest = path.join(uploadsDir, name);
    fs.mkdirSync(uploadsDir, { recursive: true });
    fs.copyFileSync(filePath, dest);
    return `/uploads/${name}`;
  }

  ensureConfigured();
  const folder = productKey ? `nizam-jewellers/${productKey}` : 'nizam-jewellers';
  const result = await cloudinary.uploader.upload(filePath, {
    folder,
    resource_type: 'image',
    use_filename: true,
    unique_filename: true,
  });
  return result.secure_url;
}

async function uploadProductImage(file, productKey) {
  if (config.imageStorage === 'local') {
    return localImagePath(file);
  }

  ensureConfigured();
  const folder = productKey ? `nizam-jewellers/${productKey}` : 'nizam-jewellers';
  try {
    const result = await cloudinary.uploader.upload(file.path, {
      folder,
      resource_type: 'image',
      use_filename: true,
      unique_filename: true,
    });
    unlinkTemp(file.path);
    return result.secure_url;
  } catch (error) {
    unlinkTemp(file.path);
    if (error.http_code === 401) {
      throw new HttpError(
        502,
        'Cloudinary rejected the upload. Check API Key and API Secret in CLOUDINARY_URL (.env).'
      );
    }
    throw new HttpError(502, error.message || 'Could not upload image to Cloudinary');
  }
}

function unlinkTemp(filePath) {
  if (filePath && filePath.startsWith(uploadsDir)) {
    fs.unlink(filePath, () => {});
  }
}

function isCloudinaryUrl(url) {
  return Boolean(url && String(url).includes('res.cloudinary.com'));
}

function publicIdFromUrl(url) {
  if (!isCloudinaryUrl(url)) return null;
  const marker = '/upload/';
  const index = url.indexOf(marker);
  if (index === -1) return null;
  let rest = url.slice(index + marker.length);
  rest = rest.replace(/^v\d+\//, '');
  rest = rest.replace(/\.[a-z0-9]+$/i, '');
  try {
    return decodeURIComponent(rest);
  } catch {
    return rest;
  }
}

async function removeMedia(url) {
  if (!url) return;
  if (isCloudinaryUrl(url)) {
    if (!isConfigured()) return;
    const publicId = publicIdFromUrl(url);
    if (publicId) {
      try {
        await cloudinary.uploader.destroy(publicId, { resource_type: 'image' });
      } catch (error) {
        console.error('Cloudinary delete failed:', error.message || error);
      }
    }
    return;
  }
  if (String(url).startsWith('/uploads/')) {
    const filePath = path.join(uploadsDir, path.basename(url));
    fs.unlink(filePath, () => {});
  }
}

function discardTempFiles(files) {
  for (const group of Object.values(files || {})) {
    for (const file of group || []) unlinkTemp(file.path);
  }
}

function cloudNameFromUrl() {
  if (!config.cloudinaryUrl) return '';
  const match = config.cloudinaryUrl.match(/@([^/?]+)/);
  return match ? match[1] : '';
}

async function checkCloudinaryConnection() {
  if (config.imageStorage === 'local') {
    const onVercel = Boolean(process.env.VERCEL);
    return {
      mode: 'local',
      configured: true,
      ok: !onVercel,
      error: onVercel
        ? 'IMAGE_STORAGE=local does not work on Vercel. Set IMAGE_STORAGE=cloudinary and CLOUDINARY_URL.'
        : undefined,
    };
  }

  if (!isConfigured()) {
    return {
      mode: 'cloudinary',
      configured: false,
      ok: false,
      error: 'CLOUDINARY_URL is not set.',
    };
  }

  try {
    const result = await cloudinary.api.ping();
    return {
      mode: 'cloudinary',
      configured: true,
      ok: result.status === 'ok',
      status: result.status,
      cloudName: cloudNameFromUrl() || undefined,
    };
  } catch (error) {
    return {
      mode: 'cloudinary',
      configured: true,
      ok: false,
      cloudName: cloudNameFromUrl() || undefined,
      error:
        error.http_code === 401
          ? 'Cloudinary rejected credentials (check API key and secret in CLOUDINARY_URL).'
          : error.message || 'Cloudinary ping failed',
    };
  }
}

module.exports = {
  isConfigured,
  checkCloudinaryConnection,
  ensurePublicImageUrl,
  uploadWhatsAppImage,
  uploadFilePath,
  uploadProductImage,
  removeMedia,
  discardTempFiles,
  isCloudinaryUrl,
};