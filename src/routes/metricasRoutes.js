import express from 'express';
import { query, validationResult } from 'express-validator';
import { Op, Sequelize } from 'sequelize';
import { verificarToken, requiereRol } from '../middlewares/auth.js';
import { Aviso, Comentario, MetricaSemanal } from '../models/index.js';
import { generalLimiter } from '../middlewares/rateLimiter.js';

export const metricasRouter = express.Router();

const DAY_IN_SECONDS = 24 * 60 * 60;

function clampAvailability(percent) {
  if (!Number.isFinite(percent)) return 0;
  if (percent < 0) return 0;
  if (percent > 100) return 100;
  return percent;
}

function classifyAvailability(percent) {
  if (percent >= 99.9) return 'activo';
  if (percent >= 97) return 'degradado';
  return 'inactivo';
}

function buildProcessAvailabilityResponse(fuente) {
  const uptimeSeconds = process.uptime();
  const availabilityPercent = clampAvailability((uptimeSeconds / DAY_IN_SECONDS) * 100);
  return {
    disponibilidad: Number(availabilityPercent.toFixed(2)),
    periodo: '24h',
    fuente,
    uptime_segundos: uptimeSeconds,
    uptime_segundos_reales: uptimeSeconds,
    estado: classifyAvailability(availabilityPercent)
  };
}

// Endpoint público para disponibilidad del sistema
metricasRouter.get(
  '/disponibilidad',
  generalLimiter,
  async (req, res) => {
    try {
      if (process.env.METRICS_ENABLED !== 'true') {
        return res.json(buildProcessAvailabilityResponse('disabled_metrics_fallback'));
      }

      const prometheusUrl = process.env.PROMETHEUS_URL || 'http://localhost:9090';
      const jobLabel = (process.env.PROMETHEUS_JOB_NAME || 'devops-app').replace(/"/g, '\\"');
      const availabilityQuery = `avg_over_time(up{job="${jobLabel}"}[24h])`;
      const uptimeQuery = `avg(time() - process_start_time_seconds{job="${jobLabel}"})`;

      const [availabilityResponse, uptimeResponse] = await Promise.all([
        fetch(`${prometheusUrl}/api/v1/query?query=${encodeURIComponent(availabilityQuery)}`),
        fetch(`${prometheusUrl}/api/v1/query?query=${encodeURIComponent(uptimeQuery)}`)
      ]);

      let uptimeSecondsReal = Number(process.uptime());
      if (uptimeResponse?.ok) {
        const uptimeData = await uptimeResponse.json();
        const uptimeResult = uptimeData?.data?.result?.[0]?.value?.[1];
        if (uptimeResult != null) {
          const parsed = Number(uptimeResult);
          if (Number.isFinite(parsed) && parsed >= 0) {
            uptimeSecondsReal = parsed;
          }
        }
      }

      if (availabilityResponse.ok) {
        const data = await availabilityResponse.json();
        const results = Array.isArray(data?.data?.result) ? data.data.result : [];

        if (data.status === 'success' && results.length > 0) {
          const samples = results
            .map((serie) => Number(serie?.value?.[1]))
            .filter((value) => Number.isFinite(value));

          if (samples.length) {
            const avgFraction = samples.reduce((sum, value) => sum + value, 0) / samples.length;
            const availabilityPercent = clampAvailability(avgFraction * 100);
            const uptimeSeconds = clampAvailability(avgFraction * 100) / 100 * DAY_IN_SECONDS;
            return res.json({
              disponibilidad: Number(availabilityPercent.toFixed(2)),
              periodo: '24h',
              fuente: 'prometheus',
              estado: classifyAvailability(availabilityPercent),
              muestras: samples.length,
              uptime_segundos: Math.round(uptimeSeconds),
              uptime_segundos_reales: Math.round(uptimeSecondsReal)
            });
          }
        }
      }

      return res.json(buildProcessAvailabilityResponse('prometheus_fallback'));
    } catch (error) {
      console.error('Error calculando disponibilidad:', error);
      const fallback = buildProcessAvailabilityResponse('process_uptime_fallback');
      fallback.error = 'Prometheus no disponible';
      return res.json(fallback);
    }
  }
);

// Aplicar autenticación a todas las demás rutas
metricasRouter.use(verificarToken);
metricasRouter.use(generalLimiter); // Rate limiting para todas las rutas de métricas

function toDateOnlyString(d) {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getWeekRange(dateStr) {
  const d = new Date(dateStr);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay(); // 0=Sun .. 6=Sat
  const diffToMonday = (day + 6) % 7; // Mon=0
  const monday = new Date(d);
  monday.setDate(d.getDate() - diffToMonday);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  return { semana_inicio: toDateOnlyString(monday), semana_fin: toDateOnlyString(sunday) };
}

metricasRouter.get(
  '/semanales',
  requiereRol('administrador', 'editor', 'visualizador'),
  [
    query('desde').optional().isISO8601(),
    query('hasta').optional().isISO8601(),
    query('pagina').optional().isInt({ min: 1 }),
    query('tamanio').optional().isInt({ min: 1, max: 100 })
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { desde, hasta } = req.query;
    const page = Number(req.query.pagina || 1);
    const limit = Number(req.query.tamanio || 20);
    const offset = (page - 1) * limit;

    const where = {};
    if (desde) where.semana_inicio = { [Op.gte]: desde };
    if (hasta) where.semana_inicio = { ...(where.semana_inicio || {}), [Op.lte]: hasta };

    const { rows, count } = await MetricaSemanal.findAndCountAll({
      where,
      order: [['semana_inicio', 'DESC']],
      offset,
      limit
    });

    res.json({ items: rows, total: count, page, limit });
  }
);

metricasRouter.post(
  '/semanales/recalcular',
  requiereRol('administrador', 'editor'),
  [query('semana').isISO8601()],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { semana } = req.query;
    const { semana_inicio, semana_fin } = getWeekRange(semana);

    // Calcular total_avisos (por rango semanal declarado en Aviso)
    const totalAvisos = await Aviso.count({
      where: {
        fecha_inicio_semana: { [Op.gte]: semana_inicio },
        fecha_fin_semana: { [Op.lte]: semana_fin }
      }
    });

    // Calcular total_comentarios (por createdAt dentro de la semana)
    const startDate = new Date(`${semana_inicio}T00:00:00`);
    const endExclusive = new Date(`${semana_fin}T00:00:00`);
    endExclusive.setDate(endExclusive.getDate() + 1);

    const totalComentarios = await Comentario.count({
      where: {
        createdAt: { [Op.gte]: startDate, [Op.lt]: endExclusive }
      }
    });

    // Calcular usuarios_activos (distintos que comentaron o crearon avisos en la semana)
    const avisosCreados = await Aviso.findAll({
      attributes: [[Sequelize.fn('DISTINCT', Sequelize.col('creado_por')), 'creado_por']],
      where: {
        fecha_inicio_semana: { [Op.gte]: semana_inicio },
        fecha_fin_semana: { [Op.lte]: semana_fin }
      },
      raw: true
    });
    const comentaron = await Comentario.findAll({
      attributes: [[Sequelize.fn('DISTINCT', Sequelize.col('usuario_id')), 'usuario_id']],
      where: { createdAt: { [Op.gte]: startDate, [Op.lt]: endExclusive } },
      raw: true
    });

    const setUsuarios = new Set([
      ...avisosCreados.map(x => x.creado_por),
      ...comentaron.map(x => x.usuario_id)
    ]);

    const usuariosActivos = setUsuarios.size;

    // Obtener métricas adicionales de Prometheus para la semana
    let prometheusMetrics = {};
    if (process.env.METRICS_ENABLED === 'true') {
      try {
        const prometheusUrl = process.env.PROMETHEUS_URL || 'http://localhost:9090';
        const startTimestamp = Math.floor(new Date(`${semana_inicio}T00:00:00`).getTime() / 1000);
        const endTimestamp = Math.floor(new Date(`${semana_fin}T23:59:59`).getTime() / 1000);

        // Consultar métricas HTTP de la semana
        const httpRequestsQuery = `sum(increase(http_requests_total[7d]))`;
        const httpResponse = await fetch(`${prometheusUrl}/api/v1/query_range?query=${encodeURIComponent(httpRequestsQuery)}&start=${startTimestamp}&end=${endTimestamp}&step=3600`);

        if (httpResponse.ok) {
          const httpData = await httpResponse.json();
          if (httpData.status === 'success' && httpData.data.result.length > 0) {
            const values = httpData.data.result[0].values;
            const totalRequests = values.reduce((sum, [, value]) => sum + parseFloat(value), 0);
            prometheusMetrics.total_requests_http = Math.round(totalRequests);
          }
        }

        // Consultar disponibilidad promedio de la semana
        const uptimeQuery = `avg_over_time(up{job="devops-app"}[7d])`;
        const uptimeResponse = await fetch(`${prometheusUrl}/api/v1/query?query=${encodeURIComponent(uptimeQuery)}&time=${endTimestamp}`);

        if (uptimeResponse.ok) {
          const uptimeData = await uptimeResponse.json();
          if (uptimeData.status === 'success' && uptimeData.data.result.length > 0) {
            const avgUptime = parseFloat(uptimeData.data.result[0].value[1]);
            prometheusMetrics.disponibilidad_promedio = parseFloat((avgUptime * 100).toFixed(2));
          }
        }
      } catch (error) {
        console.warn('No se pudieron obtener métricas de Prometheus para la semana:', error.message);
        console.error('Error completo:', error);
      }
    }

    const metricaData = {
      semana_inicio,
      semana_fin,
      total_avisos: totalAvisos,
      total_comentarios: totalComentarios,
      usuarios_activos: usuariosActivos,
      total_requests_http: prometheusMetrics.total_requests_http || null,
      disponibilidad_promedio: prometheusMetrics.disponibilidad_promedio || null
    };

    try {
      await MetricaSemanal.upsert(metricaData, {
        updateOnDuplicate: [
          'semana_fin',
          'total_avisos', 
          'total_comentarios', 
          'usuarios_activos',
          'total_requests_http',
          'disponibilidad_promedio',
          'updatedAt'
        ]
      });

      const metrica = await MetricaSemanal.findOne({ where: { semana_inicio } });
      res.status(201).json(metrica);
    } catch (dbError) {
      console.error('Error al guardar métrica semanal:', dbError);
      res.status(500).json({ error: 'Error interno del servidor al guardar métricas' });
    }
  }
);

metricasRouter.get(
  '/dashboard',
  requiereRol('administrador', 'editor', 'visualizador'),
  async (req, res) => {
    try {
      // Obtener métricas básicas del dashboard
      const totalAvisos = await Aviso.count();
      const totalComentarios = await Comentario.count();
      
      // Métricas de la última semana
      const haceUnaSemana = new Date();
      haceUnaSemana.setDate(haceUnaSemana.getDate() - 7);
      
      const avisosRecientes = await Aviso.count({
        where: { createdAt: { [Op.gte]: haceUnaSemana } }
      });
      
      const comentariosRecientes = await Comentario.count({
        where: { createdAt: { [Op.gte]: haceUnaSemana } }
      });
      
      res.json({
        total_avisos: totalAvisos,
        total_comentarios: totalComentarios,
        avisos_ultima_semana: avisosRecientes,
        comentarios_ultima_semana: comentariosRecientes,
        fecha_consulta: new Date().toISOString()
      });
    } catch (error) {
      console.error('Error obteniendo métricas del dashboard:', error);
      res.status(500).json({ error: 'Error interno del servidor' });
    }
  }
);