const express = require('express');
const { config } = require('../config');
const { insertMessage } = require('../repository');
const { HttpError } = require('../httpError');
const { asString, newId, nowIso } = require('../utils');
const { publicCatalog } = require('../catalog');
const { runHealthChecks } = require('../health');

const router = express.Router();

router.get('/health/live', (_req, res) => {
  res.json({ ok: true, alive: true, service: 'nizam-jewellers-api' });
});

router.get('/health', async (_req, res, next) => {
  try {
    const report = await runHealthChecks();
    res.status(report.ok ? 200 : 503).json(report);
  } catch (error) {
    next(error);
  }
});

router.get('/catalog', async (req, res, next) => {
  try {
    res.json(await publicCatalog(req));
  } catch (error) {
    next(error);
  }
});

router.post('/contact', async (req, res, next) => {
  try {
    const name = asString(req.body?.name, 80);
    const email = asString(req.body?.email, 120);
    const phone = asString(req.body?.phone, 30);
    const subject = asString(req.body?.subject || 'General enquiry', 120);
    const message = asString(req.body?.message, 4000);

    if (!name || !email || !message) {
      throw new HttpError(400, 'Name, email, and message are required.');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new HttpError(400, 'Invalid email address.');
    }

    const entry = {
      id: newId(),
      name,
      email,
      phone,
      subject,
      message,
      createdAt: nowIso(),
    };
    await insertMessage(entry);

    if (config.resendKey && config.contactTo) {
      try {
        await sendContactEmail(entry);
      } catch (error) {
        console.error(error);
      }
    }

    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

async function sendContactEmail(entry) {
  const text = [
    'New message from the Nizam Jewellers website',
    '',
    `Name: ${entry.name}`,
    `Email: ${entry.email}`,
    `Phone: ${entry.phone || '—'}`,
    `Subject: ${entry.subject}`,
    '',
    entry.message,
  ].join('\n');

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.resendKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: config.contactFrom,
      to: [config.contactTo],
      reply_to: entry.email,
      subject: `[Contact] ${entry.subject} — ${entry.name}`,
      text,
    }),
  });

  if (!response.ok) {
    console.error('Resend error', await response.text());
  }
}

module.exports = router;