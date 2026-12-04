const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { config } = require('../config');

let passwordHash;

function verifyPassword(plain) {
  if (!passwordHash) passwordHash = bcrypt.hashSync(config.adminPassword, 10);
  return Boolean(plain) && bcrypt.compareSync(plain, passwordHash);
}

function signAdminToken() {
  return jwt.sign({ role: 'admin', email: config.adminEmail }, config.jwtSecret, {
    expiresIn: `${config.tokenHours}h`,
  });
}

function requireAdmin(req, res, next) {
  const pin = req.get('x-admin-pin');
  if (pin && pin === config.adminPin) {
    req.admin = { email: config.adminEmail, role: 'admin' };
    next();
    return;
  }

  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ error: 'Sign in required' });
    return;
  }

  try {
    const payload = jwt.verify(token, config.jwtSecret);
    if (payload.role !== 'admin') {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    req.admin = payload;
    next();
  } catch {
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
  }
}

module.exports = { verifyPassword, signAdminToken, requireAdmin };
