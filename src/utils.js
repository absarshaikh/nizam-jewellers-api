const { randomUUID } = require('crypto');

function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .trim()
    .replace(/['"]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function uniqueSlug(items, name, currentId) {
  const base = slugify(name) || 'item';
  let slug = base;
  let n = 2;
  while (items.some((item) => item.slug === slug && item.id !== currentId)) {
    slug = `${base}-${n++}`;
  }
  return slug;
}

function nowIso() {
  return new Date().toISOString();
}

function newId() {
  return randomUUID();
}

function asString(value, max) {
  const text = String(value ?? '').trim();
  if (max && text.length > max) return text.slice(0, max);
  return text;
}

function asBool(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'boolean') return value;
  if (value === 'true' || value === '1' || value === 1) return true;
  if (value === 'false' || value === '0' || value === 0) return false;
  return fallback;
}

function asNumber(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : NaN;
}

function asStringList(value) {
  if (Array.isArray(value)) {
    return value.map((item) => asString(item, 40)).filter(Boolean);
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((item) => asString(item, 40))
      .filter(Boolean);
  }
  return [];
}

function clampInt(value, min, max, fallback) {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function absoluteUrl(req, value) {
  if (!value) return '';
  if (/^https?:\/\//i.test(value)) return value;
  const { config } = require('./config');
  const base = config.publicUrl || `${req.protocol}://${req.get('host')}`;
  const path = value.startsWith('/') ? value : `/${value}`;
  return `${base}${path}`;
}

function storeImageRef(req, value) {
  const text = asString(value, 500);
  if (!text) return '';
  const { config } = require('./config');
  const base = config.publicUrl || `${req.protocol}://${req.get('host')}`;
  if (text.startsWith(`${base}/`)) return text.slice(base.length);
  try {
    const url = new URL(text);
    if (url.pathname.startsWith('/uploads/')) return url.pathname;
  } catch {
    // Stored as a site path or an external URL that is not absolute.
  }
  return text;
}

module.exports = {
  slugify,
  uniqueSlug,
  nowIso,
  newId,
  asString,
  asBool,
  asNumber,
  asStringList,
  clampInt,
  absoluteUrl,
  storeImageRef,
};
