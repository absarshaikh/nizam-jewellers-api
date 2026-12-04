const { uploadProductImage } = require('./cloudinary');
const { HttpError } = require('./httpError');
const {
  productIdExists,
  skuTaken,
  listPublishedProducts,
} = require('./repository');
const { asString, asBool, nowIso, slugify, absoluteUrl } = require('./utils');

const SITE_CATEGORIES = [
  { id: 'ring', name: 'Ring', desc: '', image: '' },
  { id: 'bracelet', name: 'Bracelet', desc: '', image: '' },
  { id: 'pendent', name: 'Pendants', desc: '', image: '' },
  { id: 'bangle', name: 'Bangle', desc: '', image: '' },
  { id: 'necklace', name: 'Necklace', desc: '', image: '' },
  { id: 'earring', name: 'Earring', desc: '', image: '' },
];

const PANEL_CATEGORIES = [
  { id: 'gold-jewelry', name: 'Gold Jewelry', desc: '', image: '' },
  { id: 'diamond-jewelry', name: 'Diamond Jewelry', desc: '', image: '' },
  { id: 'silver-jewelry', name: 'Silver Jewelry', desc: '', image: '' },
  { id: 'gemstone-jewelry', name: 'Gemstone Jewelry', desc: '', image: '' },
  { id: 'bridal-wedding', name: 'Bridal & Wedding', desc: '', image: '' },
  { id: 'gifts-occasions', name: 'Gifts & Occasions', desc: '', image: '' },
];

const SITE_IDS = new Set(SITE_CATEGORIES.map((item) => item.id));
const PANEL_IDS = new Set(PANEL_CATEGORIES.map((item) => item.id));
const METALS = new Set(['gold', 'silver', 'diamond', 'platinum', 'mixed']);

function firstFile(files, field) {
  return files?.[field]?.[0] || null;
}

async function uniqueProductId(name, requestedId) {
  const base = slugify(requestedId || name) || `piece-${Date.now()}`;
  let id = base;
  let n = 2;
  while (await productIdExists(id)) id = `${base}-${n++}`;
  return id;
}

async function assertUniqueSku(sku, currentId) {
  if (await skuTaken(sku, currentId)) {
    throw new HttpError(400, `SKU "${sku}" is already in use.`);
  }
}

function optionalNumber(value, label) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw new HttpError(400, `${label} must be zero or more`);
  return n;
}

function blankProduct(fields) {
  const timestamp = nowIso();
  return {
    id: '',
    name: '',
    sku: '',
    categoryId: '',
    category: '',
    desc: '',
    shortDescription: '',
    description: '',
    tag: '',
    image: '',
    metals: {},
    priceInr: null,
    weightGrams: null,
    metal: 'gold',
    purity: '',
    published: true,
    featured: false,
    additionalImages: [],
    fileName: '',
    mimeType: '',
    createdAt: timestamp,
    updatedAt: timestamp,
    ...fields,
  };
}

async function productFromWebsite(body, files, existing) {
  const name = asString(body.name ?? existing?.name, 120);
  const categoryId = asString(body.categoryId ?? existing?.categoryId, 40);
  if (!name || !categoryId) throw new HttpError(400, 'Name and category are required');
  if (!SITE_IDS.has(categoryId)) throw new HttpError(400, 'Unknown category');

  const id = existing?.id || (await uniqueProductId(name, body.id));

  const imageFile = firstFile(files, 'image');
  const image = imageFile
    ? await uploadProductImage(imageFile, id)
    : existing?.image || asString(body.image, 500);
  if (!image) throw new HttpError(400, 'Listing image is required');

  const metals = { ...(existing?.metals || {}) };
  for (const key of ['gold', 'wtgold', 'rsgold']) {
    const file = firstFile(files, key);
    if (file) metals[key] = await uploadProductImage(file, id);
    else if (body[key]) metals[key] = storeImageRefFromBody(body[key]);
  }
  const sku = asString(body.sku ?? existing?.sku, 40) || existing?.sku || id.toUpperCase();
  await assertUniqueSku(sku, existing?.id);

  return blankProduct({
    ...existing,
    id,
    name,
    sku,
    categoryId,
    category: existing?.category && PANEL_IDS.has(existing.category) ? existing.category : categoryId,
    desc: asString(body.desc ?? existing?.desc, 5000),
    description: asString(body.desc ?? existing?.description ?? existing?.desc, 5000),
    shortDescription: existing?.shortDescription || '',
    tag: asString(body.tag ?? existing?.tag, 40),
    image,
    metals,
    priceInr: existing?.priceInr ?? null,
    weightGrams: existing?.weightGrams ?? null,
    metal: existing?.metal || 'gold',
    purity: existing?.purity || '',
    published: existing?.published !== false,
    featured: existing?.featured || false,
    additionalImages: existing?.additionalImages || [],
    fileName: imageFile?.originalname || existing?.fileName || '',
    mimeType: imageFile?.mimetype || existing?.mimeType || '',
    createdAt: existing?.createdAt || nowIso(),
    updatedAt: nowIso(),
  });
}

async function productFromPanel(body, files) {
  const name = asString(body.name, 120);
  const sku = asString(body.sku, 40);
  const category = asString(body.category, 40);
  const description = asString(body.description, 4000);
  if (!name) throw new HttpError(400, 'Name is required');
  if (!sku || !/^[A-Za-z0-9][A-Za-z0-9-_.]*$/.test(sku)) {
    throw new HttpError(400, 'SKU can use letters, numbers, hyphens, underscores, and dots.');
  }
  if (!PANEL_IDS.has(category) && !SITE_IDS.has(category)) {
    throw new HttpError(400, 'Unknown category');
  }
  if (!description) throw new HttpError(400, 'Description is required');

  const metal = asString(body.metal || 'gold', 20).toLowerCase();
  if (!METALS.has(metal)) throw new HttpError(400, 'Unknown metal');

  await assertUniqueSku(sku, null);
  const id = await uniqueProductId(name);

  const imageFile = firstFile(files, 'image');
  if (!imageFile) throw new HttpError(400, 'Add a main product image.');
  const image = await uploadProductImage(imageFile, id);

  const additionalImages = await Promise.all(
    (files?.additionalImages || []).map((file) => uploadProductImage(file, id))
  );
  const featured = asBool(body.featured, false);

  return blankProduct({
    id,
    name,
    sku,
    categoryId: category,
    category,
    desc: description,
    shortDescription: asString(body.shortDescription, 200),
    description,
    tag: sku,
    image,
    metals: { gold: image, wtgold: image, rsgold: image },
    priceInr: optionalNumber(body.priceInr, 'Price'),
    weightGrams: optionalNumber(body.weightGrams, 'Weight'),
    metal,
    purity: asString(body.purity, 20),
    published: asBool(body.published, true),
    featured,
    additionalImages,
    fileName: imageFile.originalname || '',
    mimeType: imageFile.mimetype || '',
  });
}

function storeImageRefFromBody(value) {
  const text = asString(value, 500);
  if (!text) return '';
  if (text.startsWith('/uploads/') || text.startsWith('http://') || text.startsWith('https://')) {
    return text;
  }
  try {
    const url = new URL(text);
    if (url.pathname.startsWith('/uploads/') || url.hostname.includes('cloudinary.com')) {
      return text;
    }
  } catch {
    return text;
  }
  return text;
}

function presentViews(views, req) {
  if (!views || typeof views !== 'object') return undefined;
  const mapped = {};
  for (const metal of ['gold', 'wtgold', 'rsgold']) {
    const angles = views[metal];
    if (!angles) continue;
    const layer = {};
    for (const angle of ['pres', 'side', 'top']) {
      if (angles[angle]) layer[angle] = absoluteUrl(req, angles[angle]);
    }
    if (Object.keys(layer).length) mapped[metal] = layer;
  }
  return Object.keys(mapped).length ? mapped : undefined;
}

function presentSiteProduct(product, req) {
  const metals = {};
  for (const key of ['gold', 'wtgold', 'rsgold']) {
    if (product.metals?.[key]) metals[key] = absoluteUrl(req, product.metals[key]);
  }
  const item = {
    id: product.id,
    categoryId: product.categoryId,
    name: product.name,
    desc: product.desc || product.description || '',
    image: absoluteUrl(req, product.image),
  };
  const tag = product.tag || (product.featured ? 'Featured' : '');
  if (tag) item.tag = tag;
  if (Object.keys(metals).length) item.metals = metals;
  const views = presentViews(product.views, req);
  if (views) item.views = views;
  return item;
}

function presentPanelItem(product, req) {
  return {
    id: product.id,
    name: product.name,
    sku: product.sku,
    category: product.category,
    shortDescription: product.shortDescription || '',
    description: product.description || product.desc || '',
    priceInr: product.priceInr ?? null,
    weightGrams: product.weightGrams ?? null,
    metal: product.metal || 'gold',
    purity: product.purity || 'NA',
    published: product.published !== false,
    featured: Boolean(product.featured),
    imageUrl: absoluteUrl(req, product.image),
    additionalImages: (product.additionalImages || []).map((image) => absoluteUrl(req, image)),
    fileName: product.fileName || '',
    mimeType: product.mimeType || '',
    uploadedAt: product.createdAt,
  };
}

async function publicCatalog(req) {
  const products = (await listPublishedProducts()).map((item) => presentSiteProduct(item, req));

  const known = new Map(SITE_CATEGORIES.map((item) => [item.id, item]));
  for (const item of PANEL_CATEGORIES) known.set(item.id, item);
  const categories = [...known.values()];

  return {
    version: 1,
    generatedAt: nowIso(),
    categories,
    products,
  };
}

function mediaUrls(product) {
  const viewUrls = [];
  for (const angles of Object.values(product?.views || {})) {
    viewUrls.push(...Object.values(angles || {}));
  }
  return [
    product?.image,
    ...(product?.additionalImages || []),
    ...Object.values(product?.metals || {}),
    ...viewUrls,
  ].filter(Boolean);
}

module.exports = {
  presentSiteProduct,
  presentPanelItem,
  productFromWebsite,
  productFromPanel,
  publicCatalog,
  mediaUrls,
};