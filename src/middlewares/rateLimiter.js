import rateLimit from 'express-rate-limit';

const ONE_MINUTE = 60 * 1000;

function buildLimiter({ windowMs = ONE_MINUTE, max, message, skipSuccessfulRequests = false }) {
  return rateLimit({
    windowMs,
    max,
    message: { error: message },
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests
  });
}

// Rate limiter general para todas las APIs (más permisivo para dashboards en tiempo real)
export const generalLimiter = buildLimiter({
  windowMs: 15 * ONE_MINUTE,
  max: 500,
  message: 'Demasiadas peticiones desde esta IP, por favor intente más tarde.'
});

// Rate limiter para autenticación
export const authLimiter = buildLimiter({
  windowMs: 15 * ONE_MINUTE,
  max: 5,
  message: 'Demasiados intentos de autenticación, por favor intente más tarde.',
  skipSuccessfulRequests: true
});

// Rate limiter para registro de usuarios
export const registerLimiter = buildLimiter({
  windowMs: ONE_MINUTE,
  max: 3,
  message: 'Demasiados intentos de registro, por favor intente más tarde.'
});

// Rate limiter para operaciones críticas
export const criticalLimiter = buildLimiter({
  windowMs: ONE_MINUTE,
  max: 10,
  message: 'Demasiadas operaciones críticas, por favor intente más tarde.'
});

// Rate limiter para búsquedas
export const searchLimiter = buildLimiter({
  windowMs: ONE_MINUTE,
  max: 30,
  message: 'Demasiadas búsquedas, por favor intente más tarde.'
});

// Rate limiter para uploads
export const uploadLimiter = buildLimiter({
  windowMs: ONE_MINUTE,
  max: 5,
  message: 'Demasiados uploads, por favor intente más tarde.'
});

// Rate limiter para WebSocket connections
export const wsLimiter = buildLimiter({
  windowMs: ONE_MINUTE,
  max: 10,
  message: 'Demasiadas conexiones WebSocket, por favor intente más tarde.'
});
