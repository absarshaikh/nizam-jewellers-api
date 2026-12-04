/** Paths that produce noisy logs without much signal. */
function shouldSkip(req) {
  const path = req.path || '';
  const url = req.originalUrl || '';
  if (path === '/favicon.ico') return true;
  if (path.startsWith('/uploads/')) return true;
  if (path.includes('health/live') || url.includes('health/live')) return true;
  return false;
}

function requestLogger({ enabled = true } = {}) {
  return (req, res, next) => {
    if (!enabled || shouldSkip(req)) {
      next();
      return;
    }

    const start = process.hrtime.bigint();

    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
      const line = JSON.stringify({
        level: res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
        time: new Date().toISOString(),
        method: req.method,
        path: req.originalUrl || req.url,
        status: res.statusCode,
        durationMs: Math.round(durationMs * 10) / 10,
        ip: req.ip,
      });
      if (res.statusCode >= 500) {
        console.error(line);
      } else {
        console.log(line);
      }
    });

    next();
  };
}

module.exports = { requestLogger };