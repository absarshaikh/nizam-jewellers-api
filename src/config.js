const path = require('path');

require('dotenv').config({
  path: path.join(__dirname, '..', '.env'),
  override: false,
});

function envTrim(...keys) {
  for (const key of keys) {
    const value = process.env[key];
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      return String(value).trim();
    }
  }
  return '';
}

const config = {
  port: Number(process.env.PORT) || 4001,
  tokenHours: 12,
  maxImageBytes: 5 * 1024 * 1024,

  get jwtSecret() {
    return envTrim('JWT_SECRET') || 'dev-only-change-me';
  },
  get adminEmail() {
    return (envTrim('ADMIN_EMAIL') || 'admin@nizamjewellers.com').toLowerCase();
  },
  get adminPassword() {
    return envTrim('ADMIN_PASSWORD') || 'admin123';
  },
  get adminPin() {
    return envTrim('ADMIN_PIN') || 'nizam2024';
  },
  get corsOrigin() {
    return envTrim('CORS_ORIGIN') || '*';
  },
  get publicUrl() {
    return envTrim('PUBLIC_URL').replace(/\/$/, '');
  },
  get contactTo() {
    return envTrim('CONTACT_TO_EMAIL');
  },
  get contactFrom() {
    return envTrim('CONTACT_FROM_EMAIL') || 'Nizam Jewellers <onboarding@resend.dev>';
  },
  get resendKey() {
    return envTrim('RESEND_API_KEY');
  },
  /** Read at runtime so Vercel injects secrets after build (not baked in as empty). */
  get mongoUri() {
    return envTrim('MONGODB_URI', 'MONGODB_URL', 'MONGO_URI');
  },
  get mongoDb() {
    return envTrim('MONGODB_DB') || 'nizam-jewellers';
  },
  get cloudinaryUrl() {
    return envTrim('CLOUDINARY_URL');
  },
  get imageStorage() {
    return (envTrim('IMAGE_STORAGE') || 'cloudinary').toLowerCase();
  },
  get whatsappNumber() {
    return (envTrim('WHATSAPP_NUMBER') || '918655431567').replace(/\D/g, '');
  },
  /** JSON request lines on stdout (visible in Vercel → Logs). Set REQUEST_LOG=false to disable. */
  get requestLogEnabled() {
    const v = envTrim('REQUEST_LOG').toLowerCase();
    if (v === 'false' || v === '0' || v === 'off') return false;
    return true;
  },
};

function mongoEnvDiagnostics() {
  const keys = ['MONGODB_URI', 'MONGODB_URL', 'MONGO_URI', 'MONGODB_DB'];
  return keys.reduce((acc, key) => {
    acc[key] = Boolean(process.env[key] && String(process.env[key]).trim());
    return acc;
  }, {});
}

module.exports = { config, mongoEnvDiagnostics };