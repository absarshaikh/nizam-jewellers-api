const fs = require('fs');
const path = require('path');
const os = require('os');
const AdmZip = require('adm-zip');
const { blankProduct } = require('./catalog');
const { HttpError } = require('./httpError');
const { uploadFilePath } = require('./cloudinary');
const { asBool, asString, nowIso, slugify } = require('./utils');
const {
  findProductById,
  findProductBySku,
  insertProduct,
  productIdExists,
  replaceProduct,
  skuTaken,
} = require('./repository');

const METAL_KEYS = ['gold', 'wtgold', 'rsgold'];

function readDocxParagraphsFromBuffer(buffer) {
  const zip = new AdmZip(buffer);
  const entry = zip.getEntry('word/document.xml');
  if (!entry) throw new HttpError(400, 'Invalid Word file: missing document.xml');
  const xml = entry.getData().toString('utf8');
  const paras = [];
  for (const chunk of xml.split(/<w:p[ >]/).slice(1)) {
    const texts = [...chunk.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((m) => m[1]);
    if (texts.length) paras.push(texts.join(''));
  }
  return paras;
}

function parseDocxProducts(paragraphs, defaultCategoryId) {
  const titleRe = /^(.+?)\s*\(([A-Za-z0-9][A-Za-z0-9-_.]*)\)\s*$/;
  const items = [];
  let current = null;

  for (const raw of paragraphs) {
    const line = raw.replace(/\u00a0/g, ' ').trim();
    if (!line) continue;
    const title = line.match(titleRe);
    if (title) {
      if (current) items.push(finishDocProduct(current, defaultCategoryId));
      current = {
        name: title[1].trim(),
        code: title[2].toUpperCase(),
        specLines: [],
        narrative: [],
      };
      continue;
    }
    if (!current) continue;
    if (/^(Metal|Gross Weight|Baguette|Round|Total Diamond|Diamond Colour)/i.test(line)) {
      current.specLines.push(line);
    } else {
      current.narrative.push(line);
    }
  }
  if (current) items.push(finishDocProduct(current, defaultCategoryId));
  return items;
}

function finishDocProduct(row, defaultCategoryId) {
  const narrative = row.narrative.join(' ').replace(/\s+/g, ' ').trim();
  const desc = [...row.specLines, narrative ? '' : null, narrative]
    .filter((line) => line !== null)
    .join('\n')
    .replace(/&amp;/g, '&')
    .trim();
  const weightMatch = desc.match(/Gross Weight:\s*([\d.]+)\s*g/i);
  const purityMatch = desc.match(/Metal:\s*(\d{1,2}K)/i);
  return {
    name: row.name,
    code: row.code,
    sku: row.code,
    desc,
    description: desc,
    shortDescription: desc.split('\n')[0] || row.name,
    weightGrams: weightMatch ? Number(weightMatch[1]) : null,
    purity: purityMatch ? purityMatch[1].toUpperCase() : '14K',
    metal: 'gold',
    categoryId: defaultCategoryId || '',
    tag: row.code,
  };
}

function classifyImage(fileName) {
  const n = fileName.toUpperCase();
  if (/\sZ\.|_Z\.|\sZ\.JPG$|_Z\.JPG$/.test(n)) return { role: 'hero' };

  let metal;
  if (/(\s|-)Y\.|PRES-Y|SIDE-Y|TOP-Y|_Y\.|_Y_/.test(n)) metal = 'gold';
  if (/(\s|-)R\.|PRES-R|SIDE-R|TOP-R|_R\.|_R_/.test(n)) metal = 'rsgold';
  if (/(\s|-)W\.|PRES-W|SIDE-W|TOP-W|_W\.|_W_/.test(n)) metal = 'wtgold';

  let view;
  if (n.includes('PRES')) view = 'pres';
  else if (n.includes('SIDE')) view = 'side';
  else if (n.includes('TOP')) view = 'top';

  if (!metal && /SIDE.*-D|SIDE-D|_SIDE/i.test(n)) {
    view = view || 'side';
    metal = 'gold';
  }
  if (!metal && /TOP.*-D|TOP-D|_TOP/i.test(n)) {
    view = view || 'top';
    metal = 'gold';
  }

  if (!metal || !view) return null;
  return { metal, view };
}

function skuFromRelativePath(relativePath) {
  const normalized = String(relativePath || '').replace(/\\/g, '/');
  const parts = normalized.split('/').filter(Boolean);
  if (parts.length >= 2) {
    return parts[parts.length - 2].toUpperCase();
  }
  const base = parts[0] || '';
  const match = base.match(/^([A-Za-z0-9][A-Za-z0-9-_.]*?)(?:[-_\s].*)?\.(jpg|jpeg|png|webp|gif)$/i);
  if (match) return match[1].toUpperCase();
  return null;
}

function groupImagesFromFiles(files) {
  const map = new Map();
  for (const file of files || []) {
    if (!/\.(jpg|jpeg|png|webp|gif)$/i.test(file.originalname || '')) continue;
    const rel = file.webkitRelativePath || file.originalname || '';
    const sku = skuFromRelativePath(rel);
    if (!sku) continue;
    if (!map.has(sku)) map.set(sku, []);
    map.get(sku).push(file);
  }
  return map;
}

function extractZipSkuGroups(zipBuffer) {
  const zip = new AdmZip(zipBuffer);
  const map = new Map();
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-bulk-'));

  for (const entry of zip.getEntries()) {
    if (entry.isDirectory) continue;
    const name = entry.entryName.replace(/\\/g, '/');
    if (name.startsWith('__MACOSX/') || path.basename(name).startsWith('.')) continue;
    if (!/\.(jpg|jpeg|png|webp|gif)$/i.test(name)) continue;

    const sku = skuFromRelativePath(name);
    if (!sku) continue;

    const outPath = path.join(tmpRoot, sku, path.basename(name));
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, entry.getData());

    if (!map.has(sku)) map.set(sku, { dir: path.join(tmpRoot, sku), files: [] });
    map.get(sku).files.push(outPath);
  }

  return { map, tmpRoot };
}

async function uploadSkuImages(productId, filePaths) {
  const hero = { url: null };
  const views = { gold: {}, wtgold: {}, rsgold: {} };

  for (const full of filePaths.sort()) {
    const kind = classifyImage(path.basename(full));
    if (!kind) continue;
    const url = await uploadFilePath(full, productId);
    if (kind.role === 'hero') {
      hero.url = url;
      continue;
    }
    if (!views[kind.metal][kind.view]) views[kind.metal][kind.view] = url;
  }

  const image =
    hero.url ||
    views.gold.pres ||
    views.rsgold.pres ||
    views.wtgold.pres ||
    Object.values(views.gold)[0] ||
    Object.values(views.rsgold)[0] ||
    Object.values(views.wtgold)[0];

  const metals = {
    gold: views.gold.pres,
    wtgold: views.wtgold.pres,
    rsgold: views.rsgold.pres,
  };

  const cleanViews = {};
  for (const metal of METAL_KEYS) {
    if (Object.keys(views[metal]).length) cleanViews[metal] = views[metal];
  }

  return {
    image,
    metals: Object.fromEntries(Object.entries(metals).filter(([, v]) => v)),
    views: Object.keys(cleanViews).length ? cleanViews : undefined,
  };
}

async function uploadSkuImagesFromMulter(productId, multerFiles) {
  const paths = [];
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-bulk-file-'));
  try {
    for (const file of multerFiles) {
      const dest = path.join(tmpDir, file.originalname || file.filename);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      if (file.path) {
        fs.copyFileSync(file.path, dest);
        paths.push(dest);
      }
    }
    return await uploadSkuImages(productId, paths);
  } finally {
    fs.rm(tmpDir, { recursive: true, force: true }, () => {});
  }
}

async function resolveProductId(sku, existing) {
  if (existing?.id) return existing.id;
  const base = slugify(sku) || sku.toLowerCase();
  if (!(await productIdExists(base))) return base;
  let id = base;
  let n = 2;
  while (await productIdExists(id)) id = `${base}-${n++}`;
  return id;
}

async function runBulkCatalogImport({ docxFile, zipFile, imageFiles, body }) {
  if (!docxFile?.buffer && !docxFile?.path) {
    throw new HttpError(400, 'Upload a Word document (.docx) with product names and SKUs.');
  }
  if (!zipFile && (!imageFiles || !imageFiles.length)) {
    throw new HttpError(400, 'Upload a .zip of SKU folders or select an image folder.');
  }

  const defaultCategory = asString(body?.category, 40);
  const published = body?.published !== undefined ? asBool(body.published, true) : true;
  const upsert = body?.mode !== 'update';

  let docBuffer;
  if (docxFile.buffer) docBuffer = docxFile.buffer;
  else docBuffer = fs.readFileSync(docxFile.path);

  const paragraphs = readDocxParagraphsFromBuffer(docBuffer);
  const docItems = parseDocxProducts(paragraphs, defaultCategory);
  const docByCode = new Map(docItems.map((item) => [item.code.toUpperCase(), item]));

  let skuGroups = new Map();
  let tmpRoot = null;

  if (zipFile) {
    const zipBuffer = zipFile.buffer || fs.readFileSync(zipFile.path);
    const extracted = extractZipSkuGroups(zipBuffer);
    skuGroups = extracted.map;
    tmpRoot = extracted.tmpRoot;
  } else {
    const fromMulter = groupImagesFromFiles(imageFiles);
    for (const [sku, files] of fromMulter) {
      skuGroups.set(sku, { multerFiles: files });
    }
  }

  const imported = [];
  const skipped = [];

  try {
    const skus = [...new Set([...skuGroups.keys(), ...docByCode.keys()])];

    for (const sku of skus) {
      const group = skuGroups.get(sku);
      if (!group) {
        skipped.push({ sku, reason: 'no images in archive/folder' });
        continue;
      }

      const doc = docByCode.get(sku);
      const existing = await findProductBySku(sku);
      if (!existing && !upsert) {
        skipped.push({ sku, reason: 'SKU not in catalogue (update-only mode)' });
        continue;
      }
      if (!existing && (await skuTaken(sku, null)) && !upsert) {
        skipped.push({ sku, reason: 'SKU conflict' });
        continue;
      }

      const productId = await resolveProductId(sku, existing);
      let media;
      try {
        if (group.files?.length) {
          media = await uploadSkuImages(productId, group.files);
        } else if (group.multerFiles?.length) {
          media = await uploadSkuImagesFromMulter(productId, group.multerFiles);
        } else {
          skipped.push({ sku, reason: 'empty image folder' });
          continue;
        }
      } catch (error) {
        skipped.push({ sku, reason: error.message || 'image upload failed' });
        continue;
      }

      if (!media.image) {
        skipped.push({ sku, reason: 'no recognizable view images (use PRES-Y, SIDE-W, etc.)' });
        continue;
      }

      const name = doc?.name || existing?.name || sku;
      const desc = doc?.desc || existing?.desc || existing?.description || name;
      const timestamp = nowIso();
      const category = doc?.categoryId || existing?.category || defaultCategory || '';
      const categoryId = category;

      const product = blankProduct({
        ...existing,
        id: productId,
        name,
        sku,
        categoryId,
        category,
        desc,
        description: desc,
        shortDescription: doc?.shortDescription || existing?.shortDescription || desc.split('\n')[0],
        tag: sku,
        image: media.image,
        metals: { ...existing?.metals, ...media.metals },
        views: media.views || existing?.views,
        priceInr: existing?.priceInr ?? null,
        weightGrams: doc?.weightGrams ?? existing?.weightGrams ?? null,
        metal: doc?.metal || existing?.metal || 'gold',
        purity: doc?.purity || existing?.purity || '14K',
        published: existing ? existing.published !== false : published,
        featured: existing?.featured || false,
        additionalImages: existing?.additionalImages || [],
        createdAt: existing?.createdAt || timestamp,
        updatedAt: timestamp,
      });

      if (existing) {
        await replaceProduct(productId, product);
        imported.push({ sku, id: productId, name, action: 'updated' });
      } else {
        await insertProduct(product);
        imported.push({ sku, id: productId, name, action: 'created' });
      }
    }

    for (const [code] of docByCode) {
      if (!skuGroups.has(code) && !imported.some((row) => row.sku === code)) {
        skipped.push({ sku: code, reason: 'listed in Word file but no image folder' });
      }
    }
  } finally {
    if (tmpRoot) fs.rm(tmpRoot, { recursive: true, force: true }, () => {});
  }

  return {
    imported,
    skipped,
    created: imported.filter((r) => r.action === 'created').length,
    updated: imported.filter((r) => r.action === 'updated').length,
  };
}

module.exports = {
  readDocxParagraphsFromBuffer,
  parseDocxProducts,
  runBulkCatalogImport,
};