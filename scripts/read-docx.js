const fs = require('fs');
const AdmZip = require('adm-zip');

function readDocxParagraphs(filePath) {
  const zip = new AdmZip(filePath);
  const xml = zip.readAsText('word/document.xml');
  const paras = [];
  const parts = xml.split(/<w:p[ >]/).slice(1);
  for (const chunk of parts) {
    const texts = [...chunk.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((m) => m[1]);
    if (texts.length) paras.push(texts.join(''));
  }
  return paras;
}

for (const file of process.argv.slice(2)) {
  console.log('\n====', file, '====\n');
  console.log(readDocxParagraphs(file).join('\n'));
}