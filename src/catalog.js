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
const PANEL_VIEW_ANGLES = ['pres', 'side', 'top'];
const PANEL_METAL_KEYS = ['gold', 'wtgold', 'rsgold'];

function panelViewFieldName(metal, angle) {
  return `view_${metal}_${angle}`;
}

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

function resolvePanelCategory(body, existing) {
  const hasField = body.category !== undefined && body.category !== null;
  const raw = hasField
    ? asString(body.category, 40)
    : asString(existing?.category ?? existing?.categoryId, 40);
  if (!raw) {
    return { category: '', categoryId: '' };
  }
  if (!PANEL_IDS.has(raw) && !SITE_IDS.has(raw)) {
    throw new HttpError(400, 'Unknown category');
  }
  return { category: raw, categoryId: raw };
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
    views: {},
    fileName: '',
    mimeType: '',
    createdAt: timestamp,
    updatedAt: timestamp,
    ...fields,
  };
}

async function buildPanelViews(body, files, existing, productId) {
  const views = { ...(existing?.views || {}) };

  for (const metal of PANEL_METAL_KEYS) {
    const layer = { ...(views[metal] || {}) };
    for (const angle of PANEL_VIEW_ANGLES) {
      const field = panelViewFieldName(metal, angle);
      const file = firstFile(files, field);
      if (file) {
        layer[angle] = await uploadProductImage(file, productId);
      } else if (body[field]) {
        layer[angle] = storeImageRefFromBody(body[field]);
      }
    }
    if (Object.keys(layer).length) views[metal] = layer;
  }

  // Legacy admin fields: view_pres → yellow gold only
  const goldLegacy = { ...(views.gold || {}) };
  let legacyTouched = false;
  for (const angle of PANEL_VIEW_ANGLES) {
    const legacyField = `view_${angle}`;
    if (goldLegacy[angle]) continue;
    const file = firstFile(files, legacyField);
    if (file) {
      goldLegacy[angle] = await uploadProductImage(file, productId);
      legacyTouched = true;
    } else if (body[legacyField]) {
      goldLegacy[angle] = storeImageRefFromBody(body[legacyField]);
      legacyTouched = true;
    }
  }
  if (legacyTouched) views.gold = goldLegacy;

  return views;
}

function metalsFromPanelViews(views, imageFallback) {
  const goldPres = views.gold?.pres || imageFallback || '';
  const wtPres = views.wtgold?.pres || goldPres;
  const rsPres = views.rsgold?.pres || goldPres;
  if (!goldPres && !wtPres && !rsPres) return {};
  return {
    gold: goldPres,
    wtgold: wtPres,
    rsgold: rsPres,
  };
}

function assertPanelViewSet(views, isCreate) {
  if (!isCreate) return;
  for (const metal of PANEL_METAL_KEYS) {
    for (const angle of PANEL_VIEW_ANGLES) {
      if (!views[metal]?.[angle]) {
        throw new HttpError(
          400,
          'Upload all 9 images: yellow, white, and rose gold — each with front (pres), side, and top.'
        );
      }
    }
  }
}

async function resolvePanelListingImage(body, files, existing, productId, views) {
  const imageFile = firstFile(files, 'image');
  if (imageFile) return uploadProductImage(imageFile, productId);
  if (views.gold?.pres) return views.gold.pres;
  if (existing?.image) return existing.image;
  return '';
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

async function productFromPanelUpdate(body, files, existing) {
  if (!existing?.id) throw new HttpError(400, 'Product to update is required');

  const name = asString(body.name ?? existing.name, 120);
  const sku = asString(body.sku ?? existing.sku, 40);
  const { category, categoryId } = resolvePanelCategory(body, existing);
  const description = asString(body.description ?? existing.description ?? existing.desc, 4000);
  if (!name) throw new HttpError(400, 'Name is required');
  if (!sku || !/^[A-Za-z0-9][A-Za-z0-9-_.]*$/.test(sku)) {
    throw new HttpError(400, 'SKU can use letters, numbers, hyphens, underscores, and dots.');
  }
  if (!description) throw new HttpError(400, 'Description is required');

  const metal = asString(body.metal ?? existing.metal ?? 'gold', 20).toLowerCase();
  if (!METALS.has(metal)) throw new HttpError(400, 'Unknown metal');

  await assertUniqueSku(sku, existing.id);

  const views = await buildPanelViews(body, files, existing, existing.id);
  const image = await resolvePanelListingImage(body, files, existing, existing.id, views);
  if (!image) throw new HttpError(400, 'Listing image is required');

  const extraUploads = await Promise.all(
    (files?.additionalImages || []).map((file) => uploadProductImage(file, existing.id))
  );
  const additionalImages = [...(existing.additionalImages || []), ...extraUploads];
  const metals = metalsFromPanelViews(views, image);

  const featured =
    body.featured !== undefined ? asBool(body.featured, false) : Boolean(existing.featured);
  const published =
    body.published !== undefined
      ? asBool(body.published, true)
      : existing.published !== false;

  return blankProduct({
    ...existing,
    id: existing.id,
    name,
    sku,
    categoryId,
    category,
    desc: description,
    shortDescription: asString(body.shortDescription ?? existing.shortDescription, 200),
    description,
    tag: sku,
    image,
    metals: Object.keys(metals).length ? metals : { gold: image, wtgold: image, rsgold: image },
    views,
    priceInr:
      body.priceInr !== undefined && body.priceInr !== ''
        ? optionalNumber(body.priceInr, 'Price')
        : existing.priceInr ?? null,
    weightGrams:
      body.weightGrams !== undefined && body.weightGrams !== ''
        ? optionalNumber(body.weightGrams, 'Weight')
        : existing.weightGrams ?? null,
    metal,
    purity: asString(body.purity ?? existing.purity, 20),
    published,
    featured,
    additionalImages,
    fileName: firstFile(files, 'image')?.originalname || existing.fileName || '',
    mimeType: firstFile(files, 'image')?.mimetype || existing.mimeType || '',
    createdAt: existing.createdAt || nowIso(),
    updatedAt: nowIso(),
  });
}

async function productFromPanel(body, files) {
  const name = asString(body.name, 120);
  const sku = asString(body.sku, 40);
  const { category, categoryId } = resolvePanelCategory(body, null);
  const description = asString(body.description, 4000);
  if (!name) throw new HttpError(400, 'Name is required');
  if (!sku || !/^[A-Za-z0-9][A-Za-z0-9-_.]*$/.test(sku)) {
    throw new HttpError(400, 'SKU can use letters, numbers, hyphens, underscores, and dots.');
  }
  if (!description) throw new HttpError(400, 'Description is required');

  const metal = asString(body.metal || 'gold', 20).toLowerCase();
  if (!METALS.has(metal)) throw new HttpError(400, 'Unknown metal');

  await assertUniqueSku(sku, null);
  const id = await uniqueProductId(name);

  const views = await buildPanelViews(body, files, null, id);
  assertPanelViewSet(views, true);
  const image = await resolvePanelListingImage(body, files, null, id, views);
  if (!image) throw new HttpError(400, 'Add yellow gold front (pres) view image.');

  const additionalImages = await Promise.all(
    (files?.additionalImages || []).map((file) => uploadProductImage(file, id))
  );
  const metals = metalsFromPanelViews(views, image);
  const featured = asBool(body.featured, false);
  const primaryFile =
    firstFile(files, 'image') ||
    firstFile(files, panelViewFieldName('gold', 'pres')) ||
    firstFile(files, 'view_pres');

  return blankProduct({
    id,
    name,
    sku,
    categoryId,
    category,
    desc: description,
    shortDescription: asString(body.shortDescription, 200),
    description,
    tag: sku,
    image,
    metals,
    views,
    priceInr: optionalNumber(body.priceInr, 'Price'),
    weightGrams: optionalNumber(body.weightGrams, 'Weight'),
    metal,
    purity: asString(body.purity, 20),
    published: asBool(body.published, true),
    featured,
    additionalImages,
    fileName: primaryFile?.originalname || '',
    mimeType: primaryFile?.mimetype || '',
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
    views: presentViews(product.views, req),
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
  productFromPanelUpdate,
  publicCatalog,
  mediaUrls,
  blankProduct,
};