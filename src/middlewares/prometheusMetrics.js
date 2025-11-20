import promClient from 'prom-client';

// Crear un registro personalizado para las métricas HTTP
export const httpMetricsRegistry = new promClient.Registry();

// Métrica para contar requests HTTP por método, ruta y código de estado
export const httpRequestsTotal = new promClient.Counter({
  name: 'http_requests_total',
  help: 'Total number of HTTP requests',
  labelNames: ['method', 'route', 'status_code'],
  registers: [httpMetricsRegistry]
});

// Métrica para medir la duración de requests HTTP
export const httpRequestDuration = new promClient.Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duration of HTTP requests in seconds',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [0.1, 0.3, 0.5, 0.7, 1, 3, 5, 7, 10],
  registers: [httpMetricsRegistry]
});

// Métricas de dominio
export const avisosCreadosTotal = new promClient.Counter({
  name: 'avisos_creados_total',
  help: 'Total de avisos creados',
  labelNames: ['usuario_id', 'rol'],
  registers: [httpMetricsRegistry]
});

export const comentariosCreadosTotal = new promClient.Counter({
  name: 'comentarios_creados_total',
  help: 'Total de comentarios creados',
  labelNames: ['usuario_id', 'rol'],
  registers: [httpMetricsRegistry]
});

export const conexionesWebsocket = new promClient.Gauge({
  name: 'websocket_conexiones',
  help: 'Conexiones WebSocket activas',
  registers: [httpMetricsRegistry]
});

export const usuariosActivos = new promClient.Gauge({
  name: 'usuarios_activos',
  help: 'Usuarios activos (conexiones WebSocket)',
  registers: [httpMetricsRegistry]
});

export const appAvailability = new promClient.Gauge({
  name: 'app_availability',
  help: 'Disponibilidad de la aplicación (1=up, 0=down)',
  registers: [httpMetricsRegistry]
});

// Middleware para capturar métricas HTTP
export function prometheusMiddleware(req, res, next) {
  const startTime = Date.now();
  
  // Interceptar el final de la respuesta
  const originalEnd = res.end;
  res.end = function(...args) {
    try {
      const duration = (Date.now() - startTime) / 1000;
      const route = req.route?.path || req.path || 'unknown';
      const method = req.method;
      const statusCode = res.statusCode.toString();
      
      // Solo registrar métricas para rutas que no sean /metrics para evitar recursión
      if (req.path !== '/metrics') {
        console.log(`Recording metrics: ${method} ${route} ${statusCode} ${duration}s`);
        
        // Incrementar contador de requests
        httpRequestsTotal.inc({
          method: method,
          route: route,
          status_code: statusCode
        });
        
        // Registrar duración del request
        httpRequestDuration.observe({
          method: method,
          route: route,
          status_code: statusCode
        }, duration);
      }
    } catch (error) {
      console.error('Error recording metrics:', error);
    }
    
    // Llamar al método original
    originalEnd.apply(this, args);
  };
  
  next();
}
