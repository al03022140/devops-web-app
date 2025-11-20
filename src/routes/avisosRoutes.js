import express from 'express';
import { body, param, validationResult } from 'express-validator';
import { Aviso, Usuario, AvisoImagen, Comentario } from '../models/index.js';
import { verificarToken, requiereRol } from '../middlewares/auth.js';
import { criticalLimiter, uploadLimiter } from '../middlewares/rateLimiter.js';
import { avisosCreadosTotal } from '../middlewares/prometheusMetrics.js';
import { logger } from '../lib/logger.js';
import { imageValidationMiddleware } from '../middlewares/imageValidator.js';
import { appEvents } from '../lib/events.js';

export const avisosRouter = express.Router();

avisosRouter.use(verificarToken);

// Listar avisos con paginación básica y creador
avisosRouter.get('/', requiereRol('administrador', 'editor', 'visualizador'), async (req, res) => {
  const { page = 1, limit = 20 } = req.query;
  const offset = (Number(page) - 1) * Number(limit);
  const { rows, count } = await Aviso.findAndCountAll({
    include: [
      { model: Usuario, as: 'creador', attributes: ['usuario_id', 'nombre', 'email'] },
      { model: Comentario, as: 'comentarios' }
    ],
    order: [['createdAt', 'DESC']],
    offset,
    limit: Number(limit),
    distinct: true
  });
  res.json({ items: rows, total: count, page: Number(page), limit: Number(limit) });
});

// Crear aviso (solo administrador)
function normalizeDate(value) {
  if (!value) return null;
  let date;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-').map(Number);
    date = new Date(year, month - 1, day);
  } else {
    date = new Date(value);
  }
  if (Number.isNaN(date.getTime())) return null;
  date.setHours(0, 0, 0, 0);
  return date;
}

function validateAvisoDates({ start, end }) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (!start || !end) {
    return { ok: false, message: 'Las fechas proporcionadas no son válidas.' };
  }

  if (start < today) {
    return { ok: false, message: 'La fecha de inicio no puede ser anterior al día actual.' };
  }

  if (end < start) {
    return { ok: false, message: 'La fecha de fin debe ser posterior o igual a la fecha de inicio.' };
  }

  return { ok: true };
}

avisosRouter.post(
  '/',
  criticalLimiter,
  requiereRol('administrador', 'editor'),
  [
    body('titulo').isString().isLength({ min: 3 }),
    body('descripcion').isString().isLength({ min: 3 }),
    body('fecha_inicio_semana').isISO8601(),
    body('fecha_fin_semana').isISO8601()
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { titulo, descripcion, fecha_inicio_semana, fecha_fin_semana } = req.body;
    const startDate = normalizeDate(fecha_inicio_semana);
    const endDate = normalizeDate(fecha_fin_semana);
    const validation = validateAvisoDates({ start: startDate, end: endDate });
    if (!validation.ok) {
      return res.status(400).json({ message: validation.message });
    }

    const creado_por = req.user.usuario_id;
    const aviso = await Aviso.create({ titulo, descripcion, fecha_inicio_semana, fecha_fin_semana, creado_por });
    avisosCreadosTotal.inc({ usuario_id: String(creado_por), rol: req.user.rol });
    logger.info('aviso_creado', { aviso_id: aviso.aviso_id, creado_por });
    appEvents.emit('aviso:changed', { action: 'created', aviso_id: aviso.aviso_id });
    res.status(201).json(aviso);
  }
);

avisosRouter.get('/:aviso_id', requiereRol('administrador', 'editor', 'visualizador'), async (req, res) => {
  const aviso = await Aviso.findByPk(req.params.aviso_id, {
    include: [
      { model: Usuario, as: 'creador', attributes: ['usuario_id', 'nombre'] },
      { model: Comentario, as: 'comentarios' }
    ]
  });
  if (!aviso) return res.status(404).json({ error: 'No encontrado' });
  res.json(aviso);
});

// Actualizar aviso (solo administrador)
avisosRouter.put(
  '/:aviso_id',
  requiereRol('administrador', 'editor'),
  [
    param('aviso_id').isInt(),
    body('titulo').optional().isString().isLength({ min: 3 }),
    body('descripcion').optional().isString().isLength({ min: 3 }),
    body('fecha_inicio_semana').optional().isISO8601(),
    body('fecha_fin_semana').optional().isISO8601(),
    body('activo').optional().isBoolean()
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const aviso = await Aviso.findByPk(req.params.aviso_id);
    if (!aviso) return res.status(404).json({ error: 'No encontrado' });
    const startDate = normalizeDate(req.body.fecha_inicio_semana ?? aviso.fecha_inicio_semana);
    const endDate = normalizeDate(req.body.fecha_fin_semana ?? aviso.fecha_fin_semana);
    const validation = validateAvisoDates({ start: startDate, end: endDate });
    if (!validation.ok) {
      return res.status(400).json({ message: validation.message });
    }

    await aviso.update(req.body);
    appEvents.emit('aviso:changed', { action: 'updated', aviso_id: aviso.aviso_id });
    res.json(aviso);
  }
);

// Eliminar aviso (solo administrador)
avisosRouter.delete('/:aviso_id', requiereRol('administrador'), async (req, res) => {
  const aviso = await Aviso.findByPk(req.params.aviso_id);
  if (!aviso) return res.status(404).json({ error: 'No encontrado' });
  await aviso.destroy();
  appEvents.emit('aviso:changed', { action: 'deleted', aviso_id: Number(req.params.aviso_id) });
  res.status(204).send();
});

// Subir imágenes de un aviso (solo administrador) - con validación completa
avisosRouter.post(
  '/:aviso_id/imagenes',
  uploadLimiter,
  requiereRol('administrador', 'editor'),
  express.json({ limit: '10mb' }),
  [param('aviso_id').isInt()],
  imageValidationMiddleware,
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const avisoId = Number(req.params.aviso_id);
    const aviso = await Aviso.findByPk(avisoId);
    if (!aviso) return res.status(404).json({ error: 'Aviso no encontrado' });

    // Las imágenes ya están validadas por imageValidationMiddleware
    const validatedImages = req.validatedImages;

    const creadas = [];
    for (const img of validatedImages) {
      const creada = await AvisoImagen.create({
        aviso_id: avisoId,
        nombre_archivo: img.filename,
        tipo_mime: img.mimeType,
        datos: img.buffer
      });
      creadas.push({
        aviso_imagen_id: creada.aviso_imagen_id,
        nombre_archivo: creada.nombre_archivo,
        tipo_mime: creada.tipo_mime,
        tamaño_bytes: img.size
      });
    }

    res.status(201).json({ 
      imagenes: creadas,
      total_size: req.totalImageSize
    });
  }
);

// Listar metadatos de imágenes de un aviso (todos los roles)
avisosRouter.get(
  '/:aviso_id/imagenes',
  requiereRol('administrador', 'editor', 'visualizador'),
  [param('aviso_id').isInt()],
  async (req, res) => {
    const avisoId = Number(req.params.aviso_id);
    const imgs = await AvisoImagen.findAll({
      where: { aviso_id: avisoId },
      order: [['createdAt', 'ASC']],
      attributes: ['aviso_imagen_id', 'nombre_archivo', 'tipo_mime', 'createdAt']
    });
    res.json(imgs);
  }
);

// Obtener binario de imagen (todos los roles)
avisosRouter.get(
  '/:aviso_id/imagenes/:imagen_id/raw',
  requiereRol('administrador', 'editor', 'visualizador'),
  [param('aviso_id').isInt(), param('imagen_id').isInt()],
  async (req, res) => {
    const { aviso_id, imagen_id } = req.params;
    const img = await AvisoImagen.findOne({ where: { aviso_id: Number(aviso_id), aviso_imagen_id: Number(imagen_id) } });
    if (!img) return res.status(404).json({ error: 'Imagen no encontrada' });
    res.setHeader('Content-Type', img.tipo_mime);
    res.setHeader('Cache-Control', 'private, max-age=300');
    return res.send(img.datos);
  }
);
