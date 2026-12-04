/**
 * Import bangle & bracelet copy (docx) + images → Cloudinary + MongoDB.
 * Usage: node scripts/import-bangles-bracelets.js
 */
const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');
const { connectDb, products } = require('../src/db');
const { uploadFilePath } = require('../src/cloudinary');
const { nowIso } = require('../src/utils');

const ROOT = path.join(__dirname, '..');
const JSON_CATALOG = path.join(
  ROOT,
  '..',
  'nizam-jewellers',
  'src',
  'assets',
  'catalog',
  'products.json'
);

const PATHS = {
  bangleDoc: 'C:\\Users\\absar\\Downloads\\BANGLE DETAILS.docx',
  braceletDoc: 'C:\\Users\\absar\\Downloads\\BRACELET.docx',
  bangleImages: 'C:\\Users\\absar\\Downloads\\BANGLES\\BANGLES',
  braceletImages: 'C:\\Users\\absar\\Downloads\\BRACELETS\\BRACELETS',
};

function readDocxParagraphs(filePath) {
  const zip = new AdmZip(filePath);
  const xml = zip.readAsText('word/document.xml');
  const paras = [];
  for (const chunk of xml.split(/<w:p[ >]/).slice(1)) {
    const texts = [...chunk.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((m) => m[1]);
    if (texts.length) paras.push(texts.join(''));
  }
  return paras;
}

function parseDocxProducts(paragraphs, categoryId) {
  const titleRe = /^(.+?)\s*\((NNB[K]?\d+)\)\s*$/i;
  const items = [];
  let current = null;

  for (const raw of paragraphs) {
    const line = raw.replace(/\u00a0/g, ' ').trim();
    if (!line) continue;
    const title = line.match(titleRe);
    if (title) {
      if (current) items.push(finishDocProduct(current));
      current = {
        name: title[1].trim(),
        code: title[2].toUpperCase(),
        categoryId,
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
  if (current) items.push(finishDocProduct(current));
  return items;
}

function finishDocProduct(row) {
  const narrative = row.narrative.join(' ').replace(/\s+/g, ' ').trim();
  const desc = [...row.specLines, narrative ? '' : null, narrative]
    .filter((line) => line !== null)
    .join('\n')
    .replace(/&amp;/g, '&')
    .trim();
  const weightMatch = desc.match(/Gross Weight:\s*([\d.]+)\s*g/i);
  return {
    name: row.name,
    code: row.code,
    categoryId: row.categoryId,
    desc,
    weightGrams: weightMatch ? Number(weightMatch[1]) : null,
    tag: row.code,
    sku: row.code,
    purity: '14K',
    metal: 'gold',
  };
}

function loadJsonCatalog() {
  if (!fs.existsSync(JSON_CATALOG)) return new Map();
  const file = JSON.parse(fs.readFileSync(JSON_CATALOG, 'utf8'));
  const map = new Map();
  for (const p of file.products || []) {
    if (p.categoryId === 'bracelet' || p.categoryId === 'bangle') {
      map.set(p.id.toLowerCase(), p);
      if (p.tag) map.set(String(p.tag).toLowerCase(), p);
    }
  }
  return map;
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

function listImageFolders(root) {
  if (!fs.existsSync(root)) return [];
  return fs
    .readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
    .map((d) => ({
      code: d.name.toUpperCase(),
      dir: path.join(root, d.name),
    }));
}

async function uploadFolderImages(productId, dir) {
  const hero = { url: null };
  const views = { gold: {}, wtgold: {}, rsgold: {} };
  const files = fs.readdirSync(dir).filter((f) => /\.(jpg|jpeg|png|webp)$/i.test(f));

  for (const file of files.sort()) {
    const full = path.join(dir, file);
    const kind = classifyImage(file);
    if (!kind) continue;
    process.stdout.write(`  upload ${file} ... `);
    const url = await uploadFilePath(full, productId);
    console.log('ok');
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
    rsgold: views.rsgold.pres,
    wtgold: views.wtgold.pres,
  };

  const cleanViews = {};
  for (const metal of ['gold', 'wtgold', 'rsgold']) {
    if (Object.keys(views[metal]).length) cleanViews[metal] = views[metal];
  }

  return { image, metals, views: Object.keys(cleanViews).length ? cleanViews : undefined };
}

async function main() {
  const jsonByCode = loadJsonCatalog();

  const docItems = [
    ...parseDocxProducts(readDocxParagraphs(PATHS.bangleDoc), 'bangle'),
    ...parseDocxProducts(readDocxParagraphs(PATHS.braceletDoc), 'bracelet'),
  ];
  const docByCode = new Map(docItems.map((item) => [item.code, item]));

  const folders = [
    ...listImageFolders(PATHS.bangleImages).map((f) => ({ ...f, categoryId: 'bangle' })),
    ...listImageFolders(PATHS.braceletImages).map((f) => ({ ...f, categoryId: 'bracelet' })),
  ];

  await connectDb();
  const imported = [];
  const skipped = [];

  for (const folder of folders) {
    const code = folder.code;
    const id = code.toLowerCase();
    const doc = docByCode.get(code);
    const json = jsonByCode.get(id) || jsonByCode.get(code.toLowerCase());

    console.log(`\n=== ${code} (${folder.categoryId}) ===`);
    const media = await uploadFolderImages(id, folder.dir);
    if (!media.image) {
      skipped.push({ code, reason: 'no usable images' });
      continue;
    }

    const name = json?.name || doc?.name || code;
    const desc = json?.desc || doc?.desc || name;
    const timestamp = nowIso();

    const product = {
      id,
      name,
      sku: code,
      categoryId: folder.categoryId,
      category: folder.categoryId,
      desc,
      description: desc,
      shortDescription: desc.split('\n')[0] || name,
      tag: code,
      image: media.image,
      metals: Object.fromEntries(Object.entries(media.metals).filter(([, v]) => v)),
      views: media.views,
      priceInr: null,
      weightGrams: doc?.weightGrams ?? null,
      metal: 'gold',
      purity: '14K',
      published: true,
      featured: false,
      additionalImages: [],
      fileName: '',
      mimeType: '',
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    await products().replaceOne({ id }, product, { upsert: true });
    imported.push({ id, name, image: product.image });
  }

  for (const doc of docItems) {
    const id = doc.code.toLowerCase();
    if (imported.some((row) => row.id === id)) continue;
    skipped.push({ code: doc.code, reason: 'no image folder in Downloads' });
  }

  console.log('\n\nImported', imported.length, 'products with Cloudinary URLs.');
  for (const row of imported) {
    console.log(`- ${row.id}: ${row.name}`);
  }
  if (skipped.length) {
    console.log('\nSkipped (copy only / no images):');
    for (const row of skipped) console.log(`- ${row.code}: ${row.reason}`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });