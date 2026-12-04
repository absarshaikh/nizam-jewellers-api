/**
 * Local sanity: env, MongoDB ping, Cloudinary ping, key routes via Express.
 * Run: node scripts/sanity.js
 */
const http = require('http');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { runHealthChecks } = require('../src/health');
const { connectDb, closeDb } = require('../src/db');
const { createApp } = require('../src/expressApp');

async function main() {
  const lines = [];
  const fail = (msg) => lines.push(`FAIL  ${msg}`);
  const pass = (msg) => lines.push(`OK    ${msg}`);

  if (!process.env.MONGODB_URI?.trim()) fail('MONGODB_URI missing in .env');
  else pass('MONGODB_URI set');

  if (!process.env.CLOUDINARY_URL?.trim()) fail('CLOUDINARY_URL missing in .env');
  else pass('CLOUDINARY_URL set');

  if ((process.env.IMAGE_STORAGE || 'cloudinary') !== 'cloudinary') {
    fail(`IMAGE_STORAGE should be cloudinary (got ${process.env.IMAGE_STORAGE})`);
  } else pass('IMAGE_STORAGE=cloudinary');

  try {
    const appExport = require('../api/index');
    if (typeof appExport !== 'function') fail('api/index.js must export Express app (function)');
    else pass('api/index.js export');
  } catch (error) {
    fail(`api/index.js load: ${error.message}`);
  }

  let report;
  try {
    report = await runHealthChecks();
    if (report.checks?.mongodb?.ok) pass(`MongoDB (${report.checks.mongodb.database})`);
    else fail(`MongoDB: ${report.checks?.mongodb?.error || 'unknown'}`);

    if (report.checks?.cloudinary?.ok) pass('Cloudinary ping');
    else fail(`Cloudinary: ${report.checks?.cloudinary?.error || 'unknown'}`);
  } catch (error) {
    fail(`Health checks: ${error.message}`);
  }

  const port = Number(process.env.SANITY_PORT) || 4099;
  const app = createApp();
  const server = http.createServer(app);

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, resolve);
  });

  try {
    const live = await getJson(`http://127.0.0.1:${port}/api/health/live`);
    if (live.ok && live.alive) pass('GET /api/health/live');
    else fail('GET /api/health/live unexpected body');

    const health = await getJson(`http://127.0.0.1:${port}/api/health`);
    if (health.checks) pass('GET /api/health (detailed)');
    else fail('GET /api/health missing checks object');

    const root = await getJson(`http://127.0.0.1:${port}/health/live`);
    if (root.ok) pass('GET /health/live (shortcut)');
    else fail('GET /health/live');

    const catalog = await getJson(`http://127.0.0.1:${port}/api/catalog`);
    const n = Array.isArray(catalog.products) ? catalog.products.length : 0;
    if (n > 0) pass(`GET /api/catalog (${n} products)`);
    else fail('GET /api/catalog empty or invalid');
  } catch (error) {
    fail(`HTTP probes: ${error.message}`);
  } finally {
    server.close();
    await closeDb().catch(() => {});
  }

  console.log(lines.join('\n'));
  const failed = lines.filter((l) => l.startsWith('FAIL')).length;
  console.log(failed ? `\n${failed} check(s) failed.` : '\nAll sanity checks passed.');
  process.exit(failed ? 1 : 0);
}

function getJson(url) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => {
        try {
          resolve(JSON.parse(body));
        } catch (error) {
          reject(new Error(`${url} → ${res.statusCode} not JSON`));
        }
      });
    });
    req.on('error', reject);
    req.setTimeout(15000, () => {
      req.destroy();
      reject(new Error(`timeout ${url}`));
    });
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});