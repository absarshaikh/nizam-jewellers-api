const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const config = {
  port: Number(process.env.PORT) || 4001,
  jwtSecret: process.env.JWT_SECRET || 'dev-only-change-me',
  adminEmail: (process.env.ADMIN_EMAIL || 'admin@nizamjewellers.com').trim().toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || 'admin123',
  adminPin: process.env.ADMIN_PIN || 'nizam2024',
  corsOrigin: process.env.CORS_ORIGIN || '*',
  publicUrl: (process.env.PUBLIC_URL || '').replace(/\/$/, ''),
  tokenHours: 12,
  maxImageBytes: 5 * 1024 * 1024,
  contactTo: process.env.CONTACT_TO_EMAIL || '',
  contactFrom: process.env.CONTACT_FROM_EMAIL || 'Nizam Jewellers <onboarding@resend.dev>',
  resendKey: process.env.RESEND_API_KEY || '',
  mongoUri: (
    process.env.MONGODB_URI ||
    process.env.MONGODB_URL ||
    process.env.MONGO_URI ||
    ''
  ).trim(),
  mongoDb: (process.env.MONGODB_DB || 'nizam-jewellers').trim(),
  cloudinaryUrl: (process.env.CLOUDINARY_URL || '').trim(),
  /** `cloudinary` (default) or `local` (saves under /uploads while testing). */
  imageStorage: (process.env.IMAGE_STORAGE || 'cloudinary').trim().toLowerCase(),
  /** E.164 digits only (no +), used in wa.me share links */
  whatsappNumber: (process.env.WHATSAPP_NUMBER || '918097355605').replace(/\D/g, ''),
};

module.exports = { config };
