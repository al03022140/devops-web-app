const levels = ['debug', 'info', 'warn', 'error'];

function now() {
  return new Date().toISOString();
}

function sanitize(obj) {
  try {
    return obj && typeof obj === 'object' ? JSON.parse(JSON.stringify(obj)) : obj;
  } catch (_) {
    return obj;
  }
}

export function createLogger({ service = 'devops-app', level = process.env.LOG_LEVEL || 'info' } = {}) {
  const currentIdx = levels.indexOf(level);
  function log(level, message, meta) {
    const idx = levels.indexOf(level);
    if (idx < currentIdx) return;
    const entry = {
      ts: now(),
      level,
      service,
      message,
      ...sanitize(meta)
    };
    process.stdout.write(JSON.stringify(entry) + '\n');
  }
  return {
    debug: (m, meta) => log('debug', m, meta),
    info: (m, meta) => log('info', m, meta),
    warn: (m, meta) => log('warn', m, meta),
    error: (m, meta) => log('error', m, meta)
  };
}

export const logger = createLogger();

export function requestLogger(req, res, next) {
  const start = Date.now();
  const cid = req.headers['x-correlation-id'] || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  req.correlationId = cid;
  const { method, url } = req;
  res.on('finish', () => {
    const durationMs = Date.now() - start;
    const status = res.statusCode;
    const user = req.user || {};
    logger.info('http_request_completed', {
      method,
      url,
      status,
      duration_ms: durationMs,
      user_id: user.usuario_id,
      user_rol: user.rol,
      correlation_id: cid
    });
  });
  next();
}

