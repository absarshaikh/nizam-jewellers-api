const { config } = require('./config');
const { asString, absoluteUrl } = require('./utils');

function buildShareMessage(caption, imageUrl) {
  const title = asString(caption, 500);
  if (title && imageUrl) return `${title}\n\n${imageUrl}`;
  if (imageUrl) return imageUrl;
  return title || '';
}

function whatsAppShareUrl(caption, imageUrl) {
  const message = buildShareMessage(caption, imageUrl);
  if (!message) return `https://wa.me/${config.whatsappNumber}`;
  return `https://wa.me/${config.whatsappNumber}?text=${encodeURIComponent(message)}`;
}

function presentWhatsAppImage(row, req) {
  const caption = row.caption || row.title || '';
  const url = absoluteUrl(req, row.url);
  return {
    id: row.id,
    title: row.title || '',
    caption: row.caption || '',
    url,
    publicId: row.publicId || '',
    width: row.width ?? null,
    height: row.height ?? null,
    bytes: row.bytes ?? null,
    format: row.format || '',
    fileName: row.fileName || '',
    mimeType: row.mimeType || '',
    createdAt: row.createdAt,
    shareMessage: buildShareMessage(caption, url),
    whatsappShareUrl: whatsAppShareUrl(caption, url),
  };
}

function buildProductInquiryMessage(row) {
  const lines = [
    '🟡 Nizam Jewellers Inquiry',
    '',
    `Name: ${row.productName || row.name || 'Product enquiry'}`,
    row.sku ? `SKU: ${row.sku}` : '',
    row.category ? `Category: ${row.category}` : '',
    row.color ? `Color: ${row.color}` : '',
    row.purity ? `Purity: ${row.purity}` : '',
    row.diamondType ? `Diamond: ${row.diamondType}` : '',
    row.ringSize ? `Ring size: ${row.ringSize}` : '',
    row.description ? `Details: ${row.description}` : '',
    row.imageUrl ? `Image: ${row.imageUrl}` : '',
    row.productUrl ? `Product link: ${row.productUrl}` : '',
  ].filter(Boolean);
  return lines.join('\n').trim();
}

function buildCustomDesignMessage(row) {
  const lines = [
    '🟡 Custom design request — Nizam Jewellers',
    '',
    row.name ? `Name: ${row.name}` : '',
    row.phone ? `Phone: ${row.phone}` : '',
    row.email ? `Email: ${row.email}` : '',
    '',
    row.pieceType ? `Piece: ${row.pieceType}` : '',
    row.metal ? `Metal: ${row.metal}` : '',
    row.purity ? `Purity: ${row.purity}` : '',
    row.diamondType ? `Stone: ${row.diamondType}` : '',
    row.budget ? `Budget: ${row.budget}` : '',
    row.occasion ? `Occasion: ${row.occasion}` : '',
    row.timeline ? `Timeline: ${row.timeline}` : '',
    row.sizeNotes ? `Size / fit: ${row.sizeNotes}` : '',
    '',
    row.description ? 'Design brief:' : '',
    row.description || '',
    row.imageUrl ? `\nReference image:\n${row.imageUrl}` : '',
  ].filter(Boolean);
  return lines.join('\n').trim();
}

function presentWhatsAppRequest(row) {
  const message =
    row.type === 'custom_design'
      ? buildCustomDesignMessage(row)
      : buildProductInquiryMessage(row);
  return {
    id: row.id,
    type: row.type,
    name: row.name || '',
    phone: row.phone || '',
    email: row.email || '',
    productId: row.productId || '',
    productName: row.productName || '',
    sku: row.sku || '',
    category: row.category || '',
    color: row.color || '',
    purity: row.purity || '',
    diamondType: row.diamondType || '',
    ringSize: row.ringSize || '',
    productUrl: row.productUrl || '',
    description: row.description || '',
    imageUrl: row.imageUrl || '',
    imageFileName: row.imageFileName || '',
    status: row.status || 'new',
    createdAt: row.createdAt,
    message,
    whatsappShareUrl: whatsAppShareUrl(message, ''),
  };
}

module.exports = {
  presentWhatsAppImage,
  presentWhatsAppRequest,
  whatsAppShareUrl,
  buildShareMessage,
  buildProductInquiryMessage,
  buildCustomDesignMessage,
};