import express from 'express';
import dotenv from 'dotenv';
import { logger, requestLogger } from './lib/logger.js';
import cors from 'cors';
import promClient from 'prom-client';
import path from 'path';
import { fileURLToPath } from 'url';
import { sequelize } from './lib/db.js';
import { initModels } from './models/index.js';
import { authRouter } from './routes/authRoutes.js';
import { usersRouter } from './routes/userRoutes.js';
import { avisosRouter } from './routes/avisosRoutes.js';
import { comentariosRouter } from './routes/comentariosRoutes.js';
import { metricasRouter } from './routes/metricasRoutes.js'
import { seedAdmin } from './seeds/seedAdmin.js';
import { generalLimiter } from './middlewares/rateLimiter.js';
import { prometheusMiddleware, httpMetricsRegistry } from './middlewares/prometheusMetrics.js';
import { usuariosActivos, appAvailability } from './middlewares/prometheusMetrics.js';
import http from 'http';
import { WebSocketServer } from 'ws';
import { appEvents } from './lib/events.js';
import { Comentario } from './models/index.js';
import { verificarTokenString } from './middlewares/auth.js';
import { conexionesWebsocket } from './middlewares/prometheusMetrics.js';

dotenv.config();

const app = express();

// Resolver __dirname en módulos ES y servir archivos estáticos
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDir = path.join(__dirname, '..', 'public');

const sendStaticPage = (filename) => (_req, res, next) => {
  const filePath = path.join(publicDir, filename);
  res.sendFile(filePath, (err) => {
    if (err) {
      next(err);
    }
  });
};

const serveIndex = sendStaticPage('index.html');
const serveDashboard = sendStaticPage('dashboard.html');

app.use(cors());
app.use(express.json());
app.use(requestLogger);
app.use(express.static(publicDir));
// Servir imágenes que están fuera de la carpeta public (e.g. /images/*)
app.use('/images', express.static(path.join(__dirname, '..', 'images')));

// Middleware de métricas HTTP (solo si las métricas están habilitadas)
if (process.env.METRICS_ENABLED === 'true') {
  logger.info('metrics_middleware_enabled');
  app.use(prometheusMiddleware);
}

// Rate limiting global (solo en producción)
if (process.env.NODE_ENV !== 'test') {
  app.use('/api/', generalLimiter);
}

if (process.env.METRICS_ENABLED === 'true') {
  const register = new promClient.Registry();
  
  // Registrar métricas por defecto de Node.js
  promClient.collectDefaultMetrics({ register });
  
  app.get('/metrics', async (_req, res) => {
    try {
      // Obtener métricas por defecto
      const defaultMetrics = await register.metrics();
      // Obtener métricas HTTP personalizadas
      const httpMetrics = await httpMetricsRegistry.metrics();
      
      // Combinar ambas métricas
      const combinedMetrics = defaultMetrics + httpMetrics;
      
      res.set('Content-Type', register.contentType);
      res.end(combinedMetrics);
    } catch (error) {
      logger.error('metrics_endpoint_error', { error: error?.message });
      res.status(500).end('Error getting metrics');
    }
  });
}

app.get('/health', (_req, res) => {
  try {
    if (process.env.METRICS_ENABLED === 'true') {
      appAvailability.set(1);
    }
  } catch {}
  res.json({ status: 'ok', uptime: process.uptime() });
});

app.use('/api/auth', authRouter);
app.use('/api/users', usersRouter);
app.use('/api/avisos', avisosRouter);
app.use('/api/comentarios', comentariosRouter);
app.use('/api/metricas', metricasRouter);

// Páginas estáticas principales
app.get('/', serveIndex);
app.get('/login', serveIndex);
app.get(['/dashboard', '/dashboard/'], serveDashboard);
app.get('/dashboard/*', serveDashboard);

// Fallback para soportar deep-links sin romper APIs
app.get('*', (req, res, next) => {
  if (req.method !== 'GET') {
    return next();
  }
  if (/^(\/api|\/metrics|\/health|\/comments)/.test(req.path)) {
    return next();
  }
  if (path.extname(req.path)) {
    return res.status(404).end();
  }
  return serveIndex(req, res, next);
});



const port = process.env.PORT || 3000;

async function start() {
  try {
    await sequelize.authenticate();
    await initModels(sequelize);
    await sequelize.sync();
    await seedAdmin();

    // Create HTTP server and attach WebSocket server for real-time comments
    const server = http.createServer(app);

    const wss = new WebSocketServer({ server, path: '/comments' });
    wss.on('connection', (ws, req) => {
      try {
        const url = new URL(req.url, `http://${req.headers.host}`);
        const token = url.searchParams.get('token');
        const user = verificarTokenString(token);
        if (!user) {
          logger.warn('ws_unauthorized_connection');
          ws.close(1008, 'Unauthorized');
          return;
        }
        ws.user = user;
        ws.send(JSON.stringify({ type: 'welcome', message: 'Connected to comments stream' }));
        conexionesWebsocket.inc();
        usuariosActivos.inc();
        logger.info('ws_connection_open', { user_id: user.usuario_id, user_rol: user.rol });
        ws.on('close', () => {
          logger.info('ws_connection_close', { user_id: user.usuario_id });
          conexionesWebsocket.dec();
          usuariosActivos.dec();
        });
      } catch (e) {
        logger.error('ws_connection_error', { error: e?.message });
        ws.close(1011, 'Error');
      }
    });

    // Broadcast helper
    function broadcast(data) {
      const msg = typeof data === 'string' ? data : JSON.stringify(data);
      wss.clients.forEach((client) => {
        if (client.readyState === 1) {
          client.send(msg);
        }
      });
    }

    // Listen to app events and broadcast
    appEvents.on('comment:created', async (commentId) => {
      try {
        const c = await Comentario.findByPk(commentId, { include: ['autor', 'aviso'] });
        if (c) {
          broadcast({ type: 'new_comment', comment: c.toJSON() });
          broadcast({ type: 'metrics:update', source: 'comment' });
        }
      } catch (e) {
        // swallow
      }
    });

    appEvents.on('aviso:changed', (payload = {}) => {
      broadcast({ type: 'aviso:changed', ...payload });
      broadcast({ type: 'metrics:update', source: 'aviso' });
    });

    appEvents.on('user:changed', (payload = {}) => {
      broadcast({ type: 'user:changed', ...payload });
      broadcast({ type: 'metrics:update', source: 'user' });
    });

    server.listen(port, () => {
      logger.info('server_started', { port });
      try {
        if (process.env.METRICS_ENABLED === 'true') {
          appAvailability.set(1);
        }
      } catch {}
    });
  } catch (err) {
    logger.error('server_start_failed', { error: err?.message });
    try {
      if (process.env.METRICS_ENABLED === 'true') {
        appAvailability.set(0);
      }
    } catch {}
    process.exit(1);
  }
}

if (process.env.NODE_ENV !== 'test') {
  start();
}

export { app, start };
