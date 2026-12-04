/**
 * Generates docs/Nizam-Jewellers-System-Requirements.pdf from the HTML source.
 * Usage: node scripts/generate-requirements-pdf.js
 */
const path = require('path');
const fs = require('fs');

const root = path.join(__dirname, '..');
const htmlPath = path.join(root, 'docs', 'Nizam-Jewellers-System-Requirements.html');
const pdfPath = path.join(root, 'docs', 'Nizam-Jewellers-System-Requirements.pdf');

async function main() {
  if (!fs.existsSync(htmlPath)) {
    console.error('Missing HTML:', htmlPath);
    process.exit(1);
  }

  let puppeteer;
  try {
    puppeteer = await import('puppeteer');
    if (puppeteer.default) puppeteer = puppeteer.default;
  } catch (error) {
    console.error(
      'Could not load puppeteer. Run: npm install puppeteer --save-dev (in nizam-jewellers-api), then re-run this script.'
    );
    console.error(error.message || error);
    process.exit(1);
  }

  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  try {
    const page = await browser.newPage();
    await page.goto(`file:///${htmlPath.replace(/\\/g, '/')}`, {
      waitUntil: 'networkidle0',
    });
    await page.pdf({
      path: pdfPath,
      format: 'A4',
      printBackground: true,
      margin: { top: '12mm', right: '12mm', bottom: '14mm', left: '12mm' },
    });
    console.log('Wrote', pdfPath);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});