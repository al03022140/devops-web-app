import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import express from 'express';
import cors from 'cors';
import { sequelize } from '../src/lib/db.js';
import { initModels } from '../src/models/index.js';
import { authRouter } from '../src/routes/authRoutes.js';
import { usersRouter } from '../src/routes/userRoutes.js';
import { avisosRouter } from '../src/routes/avisosRoutes.js';
import { comentariosRouter } from '../src/routes/comentariosRoutes.js';
import { metricasRouter } from '../src/routes/metricasRoutes.js';
import { seedAdmin } from '../src/seeds/seedAdmin.js';

// Create test app
const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

function nextWeekRange(weeksAhead = 0) {
  const now = new Date();
  const day = now.getDay();
  const diffToMonday = (1 - day + 7) % 7;
  const monday = new Date(now);
  monday.setDate(now.getDate() + diffToMonday + weeksAhead * 7);
  monday.setHours(0,0,0,0);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  return {
    inicio: monday.toISOString().slice(0,10),
    fin: sunday.toISOString().slice(0,10)
  };
}

app.use('/api/auth', authRouter);
app.use('/api/users', usersRouter);
app.use('/api/avisos', avisosRouter);
app.use('/api/comentarios', comentariosRouter);
app.use('/api/metricas', metricasRouter);

describe('E2E: Flujo Completo de la Aplicación', () => {
  let adminToken;
  let editorToken;
  let visualizadorToken;
  let avisoId;
  let comentarioId;
  let editorUserId;
  let visualizadorUserId;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_key_for_ci';
    await sequelize.authenticate();
    await initModels(sequelize);
    await sequelize.sync({ force: true });
    await seedAdmin();
    
    // Login admin
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: process.env.ADMIN_EMAIL || 'admin@example.com', password: process.env.ADMIN_PASSWORD || 'Admin1234!' });
    expect(loginRes.status).toBe(200);
    adminToken = loginRes.body.token;
  });

  afterAll(async () => {
    await sequelize.close();
  });

  // ========== GESTIÓN DE USUARIOS ==========
  describe('Gestión de Usuarios', () => {
    test('Admin puede crear usuario Editor', async () => {
      const res = await request(app)
        .post('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          nombre: 'Editor Test',
          email: 'editor@test.com',
          contraseña: 'Editor123!',
          rol: 'editor'
        });
      expect(res.status).toBe(201);
      expect(res.body).toHaveProperty('usuario_id');
      expect(res.body.rol).toBe('editor');
      editorUserId = res.body.usuario_id;
    });

    test('Admin puede crear usuario Visualizador', async () => {
      const res = await request(app)
        .post('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          nombre: 'Viewer Test',
          email: 'viewer@test.com',
          contraseña: 'Viewer123!',
          rol: 'visualizador'
        });
      expect(res.status).toBe(201);
      expect(res.body).toHaveProperty('usuario_id');
      expect(res.body.rol).toBe('visualizador');
      visualizadorUserId = res.body.usuario_id;
    });

    test('Editor puede hacer login', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'editor@test.com', password: 'Editor123!' });
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('token');
      editorToken = res.body.token;
    });

    test('Visualizador puede hacer login', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'viewer@test.com', password: 'Viewer123!' });
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('token');
      visualizadorToken = res.body.token;
    });

    test('Admin puede listar todos los usuarios', async () => {
      const res = await request(app)
        .get('/api/users')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBeGreaterThanOrEqual(3);
    });

    test('Admin puede actualizar usuario', async () => {
      const res = await request(app)
        .put(`/api/users/${editorUserId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ nombre: 'Editor Updated' });
      expect(res.status).toBe(200);
      expect(res.body.nombre).toBe('Editor Updated');
    });
  });

  // ========== GESTIÓN DE AVISOS ==========
  describe('Gestión de Avisos', () => {
    test('Admin puede crear aviso', async () => {
      const r = nextWeekRange(0);
      const res = await request(app)
        .post('/api/avisos')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          titulo: 'Aviso Semana 1',
          descripcion: 'Tareas y objetivos de la primera semana',
          fecha_inicio_semana: r.inicio,
          fecha_fin_semana: r.fin
        });
      expect(res.status).toBe(201);
      expect(res.body).toHaveProperty('aviso_id');
      avisoId = res.body.aviso_id;
    });

    test('Editor puede crear aviso', async () => {
      const r = nextWeekRange(1);
      const res = await request(app)
        .post('/api/avisos')
        .set('Authorization', `Bearer ${editorToken}`)
        .send({
          titulo: 'Aviso Semana 2',
          descripcion: 'Tareas de la segunda semana',
          fecha_inicio_semana: r.inicio,
          fecha_fin_semana: r.fin
        });
      expect(res.status).toBe(201);
      expect(res.body).toHaveProperty('aviso_id');
    });

    test('Visualizador NO puede crear aviso', async () => {
      const r = nextWeekRange(2);
      const res = await request(app)
        .post('/api/avisos')
        .set('Authorization', `Bearer ${visualizadorToken}`)
        .send({
          titulo: 'Aviso Semana 3',
          descripcion: 'Intento de visualizador',
          fecha_inicio_semana: r.inicio,
          fecha_fin_semana: r.fin
        });
      expect(res.status).toBe(403);
    });

    test('Todos los roles pueden listar avisos', async () => {
      const adminRes = await request(app)
        .get('/api/avisos?page=1&limit=10')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminRes.status).toBe(200);
      expect(adminRes.body).toHaveProperty('items');

      const editorRes = await request(app)
        .get('/api/avisos?page=1&limit=10')
        .set('Authorization', `Bearer ${editorToken}`);
      expect(editorRes.status).toBe(200);

      const viewerRes = await request(app)
        .get('/api/avisos?page=1&limit=10')
        .set('Authorization', `Bearer ${visualizadorToken}`);
      expect(viewerRes.status).toBe(200);
    });

    test('Admin puede obtener detalle de aviso', async () => {
      const res = await request(app)
        .get(`/api/avisos/${avisoId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      expect(res.body.aviso_id).toBe(avisoId);
      expect(res.body.titulo).toBe('Aviso Semana 1');
    });

    test('Admin puede actualizar aviso', async () => {
      const res = await request(app)
        .put(`/api/avisos/${avisoId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ titulo: 'Aviso Semana 1 - Actualizado' });
      expect(res.status).toBe(200);
      expect(res.body.titulo).toBe('Aviso Semana 1 - Actualizado');
    });

    test('Visualizador NO puede actualizar aviso', async () => {
      const res = await request(app)
        .put(`/api/avisos/${avisoId}`)
        .set('Authorization', `Bearer ${visualizadorToken}`)
        .send({ titulo: 'Intento de actualizar' });
      expect(res.status).toBe(403);
    });
  });

  // ========== SISTEMA DE COMENTARIOS ==========
  describe('Sistema de Comentarios', () => {
    test('Admin puede comentar en aviso', async () => {
      const res = await request(app)
        .post('/api/comentarios')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ aviso_id: avisoId, comentario: 'Primer comentario del admin' });
      expect(res.status).toBe(201);
      expect(res.body).toHaveProperty('comentario_id');
      comentarioId = res.body.comentario_id;
    });

    test('Editor puede comentar en aviso', async () => {
      const res = await request(app)
        .post('/api/comentarios')
        .set('Authorization', `Bearer ${editorToken}`)
        .send({ aviso_id: avisoId, comentario: 'Comentario del editor' });
      expect(res.status).toBe(201);
    });

    test('Visualizador puede comentar en aviso', async () => {
      const res = await request(app)
        .post('/api/comentarios')
        .set('Authorization', `Bearer ${visualizadorToken}`)
        .send({ aviso_id: avisoId, comentario: 'Comentario del visualizador' });
      expect(res.status).toBe(201);
    });

    test('Listar comentarios por aviso', async () => {
      const res = await request(app)
        .get(`/api/comentarios/aviso/${avisoId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBeGreaterThanOrEqual(3);
    });

    test('Listar todos los comentarios con filtros', async () => {
      const res = await request(app)
        .get('/api/comentarios?page=1&limit=20')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('items');
      expect(res.body).toHaveProperty('total');
    });

    test('Usuario puede eliminar su propio comentario', async () => {
      // Crear comentario con editor
      const createRes = await request(app)
        .post('/api/comentarios')
        .set('Authorization', `Bearer ${editorToken}`)
        .send({ aviso_id: avisoId, comentario: 'Para eliminar' });
      const comentarioEditorId = createRes.body.comentario_id;

      // Editor elimina su comentario
      const deleteRes = await request(app)
        .delete(`/api/comentarios/${comentarioEditorId}`)
        .set('Authorization', `Bearer ${editorToken}`);
      expect(deleteRes.status).toBe(204);
    });

    test('Admin puede eliminar cualquier comentario', async () => {
      const res = await request(app)
        .delete(`/api/comentarios/${comentarioId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(204);
    });

    test('Usuario NO puede eliminar comentario de otro', async () => {
      // Admin crea comentario
      const createRes = await request(app)
        .post('/api/comentarios')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ aviso_id: avisoId, comentario: 'Del admin' });
      const comentarioAdminId = createRes.body.comentario_id;

      // Editor intenta eliminar
      const deleteRes = await request(app)
        .delete(`/api/comentarios/${comentarioAdminId}`)
        .set('Authorization', `Bearer ${editorToken}`);
      expect(deleteRes.status).toBe(403);
    });
  });

  // ========== GESTIÓN DE IMÁGENES ==========
  describe('Gestión de Imágenes', () => {
    test('Subir imagen PNG válida al aviso', async () => {
      const png1x1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGNgYAAAAAMAAWgmWQ0AAAAASUVORK5CYII=';
      const upload = await request(app)
        .post(`/api/avisos/${avisoId}/imagenes`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ 
          imagenes: [{ 
            nombre_archivo: 'test.png', 
            tipo_mime: 'image/png', 
            datos_base64: `data:image/png;base64,${png1x1}` 
          }] 
        });
      expect(upload.status).toBe(201);
      expect(Array.isArray(upload.body.imagenes)).toBe(true);
      expect(upload.body.imagenes.length).toBe(1);
    });

    test('Rechazar imagen con tipo MIME inválido', async () => {
      const upload = await request(app)
        .post(`/api/avisos/${avisoId}/imagenes`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ 
          imagenes: [{ 
            nombre_archivo: 'test.txt', 
            tipo_mime: 'text/plain', 
            datos_base64: 'SGVsbG8gd29ybGQ=' 
          }] 
        });
      expect(upload.status).toBe(400);
      expect(upload.body).toHaveProperty('error');
    });

    test('Rechazar imagen con firma incorrecta', async () => {
      // Datos que no son PNG pero declaran serlo
      const fakePng = Buffer.from('esto no es una imagen').toString('base64');
      const upload = await request(app)
        .post(`/api/avisos/${avisoId}/imagenes`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ 
          imagenes: [{ 
            nombre_archivo: 'fake.png', 
            tipo_mime: 'image/png', 
            datos_base64: fakePng 
          }] 
        });
      expect(upload.status).toBe(400);
    });

    test('Listar metadatos de imágenes', async () => {
      const list = await request(app)
        .get(`/api/avisos/${avisoId}/imagenes`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(list.status).toBe(200);
      expect(Array.isArray(list.body)).toBe(true);
    });

    test('Obtener imagen raw', async () => {
      // Primero obtener lista
      const list = await request(app)
        .get(`/api/avisos/${avisoId}/imagenes`)
        .set('Authorization', `Bearer ${adminToken}`);
      
      if (list.body.length > 0) {
        const imagenId = list.body[0].aviso_imagen_id;
        const raw = await request(app)
          .get(`/api/avisos/${avisoId}/imagenes/${imagenId}/raw`)
          .set('Authorization', `Bearer ${adminToken}`);
        expect(raw.status).toBe(200);
        expect(raw.headers['content-type']).toContain('image/');
      }
    });

    test('Visualizador NO puede subir imágenes', async () => {
      const png1x1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGNgYAAAAAMAAWgmWQ0AAAAASUVORK5CYII=';
      const upload = await request(app)
        .post(`/api/avisos/${avisoId}/imagenes`)
        .set('Authorization', `Bearer ${visualizadorToken}`)
        .send({ 
          imagenes: [{ 
            nombre_archivo: 'test.png', 
            tipo_mime: 'image/png', 
            datos_base64: `data:image/png;base64,${png1x1}` 
          }] 
        });
      expect(upload.status).toBe(403);
    });
  });

  // ========== MÉTRICAS ==========
  describe('Métricas Semanales', () => {
    test('Admin puede recalcular métricas semanales', async () => {
      const r = nextWeekRange(0);
      const res = await request(app)
        .post(`/api/metricas/semanales/recalcular?semana=${r.inicio}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(201);
      expect(res.body).toHaveProperty('semana_inicio');
      expect(res.body).toHaveProperty('total_avisos');
      expect(res.body).toHaveProperty('total_comentarios');
    });

    test('Todos los roles pueden listar métricas', async () => {
      const res = await request(app)
        .get('/api/metricas/semanales?pagina=1&tamanio=10')
        .set('Authorization', `Bearer ${visualizadorToken}`);
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('items');
    });

    test('Editor puede recalcular métricas', async () => {
      const r = nextWeekRange(1);
      const res = await request(app)
        .post(`/api/metricas/semanales/recalcular?semana=${r.inicio}`)
        .set('Authorization', `Bearer ${editorToken}`);
      expect(res.status).toBe(201);
    });

    test('Visualizador NO puede recalcular métricas', async () => {
      const r = nextWeekRange(2);
      const res = await request(app)
        .post(`/api/metricas/semanales/recalcular?semana=${r.inicio}`)
        .set('Authorization', `Bearer ${visualizadorToken}`);
      expect(res.status).toBe(403);
    });
  });

  // ========== VALIDACIONES Y SEGURIDAD ==========
  describe('Validaciones y Seguridad', () => {
    test('Rechazar login con credenciales inválidas', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'noexiste@test.com', password: 'Wrong123!' });
      expect(res.status).toBe(401);
    });

    test('Rechazar acceso sin token', async () => {
      const res = await request(app)
        .get('/api/avisos');
      expect(res.status).toBe(401);
    });

    test('Rechazar token inválido', async () => {
      const res = await request(app)
        .get('/api/avisos')
        .set('Authorization', 'Bearer tokeninvalido123');
      expect(res.status).toBe(401);
    });

    test('Validar token válido', async () => {
      const res = await request(app)
        .get('/api/auth/validate')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('valid', true);
      expect(res.body).toHaveProperty('user');
    });

    test('Rechazar creación de aviso con datos inválidos', async () => {
      const res = await request(app)
        .post('/api/avisos')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ titulo: 'AB' }); // Título muy corto
      expect(res.status).toBe(400);
    });

    test('Rechazar creación de comentario vacío', async () => {
      const res = await request(app)
        .post('/api/comentarios')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ aviso_id: avisoId, comentario: '' });
      expect(res.status).toBe(400);
    });
  });

  // ========== ELIMINACIONES EN CASCADA ==========
  describe('Eliminación de Recursos', () => {
    test('Solo Admin puede eliminar avisos', async () => {
      // Crear aviso para eliminar
      const createRes = await request(app)
        .post('/api/avisos')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          titulo: 'Aviso para eliminar',
          descripcion: 'Este aviso será eliminado',
          fecha_inicio_semana: nextWeekRange(3).inicio,
          fecha_fin_semana: nextWeekRange(3).fin
        });
      const avisoIdParaEliminar = createRes.body.aviso_id;

      // Editor intenta eliminar
      const editorDeleteRes = await request(app)
        .delete(`/api/avisos/${avisoIdParaEliminar}`)
        .set('Authorization', `Bearer ${editorToken}`);
      expect(editorDeleteRes.status).toBe(403);

      // Admin elimina
      const adminDeleteRes = await request(app)
        .delete(`/api/avisos/${avisoIdParaEliminar}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminDeleteRes.status).toBe(204);

      // Verificar que fue eliminado
      const getRes = await request(app)
        .get(`/api/avisos/${avisoIdParaEliminar}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(getRes.status).toBe(404);
    });

    test('Solo Admin puede eliminar usuarios', async () => {
      const deleteRes = await request(app)
        .delete(`/api/users/${visualizadorUserId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(deleteRes.status).toBe(204);
    });
  });
});
