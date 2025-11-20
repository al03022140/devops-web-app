import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import WebSocket from 'ws';
import { generarToken } from '../src/middlewares/auth.js';

let serverUrl = 'http://localhost:3000';

describe('Métricas y WebSocket', () => {
  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
  process.env.METRICS_ENABLED = 'true';
  process.env.PORT = '3050';
    serverUrl = `http://localhost:${process.env.PORT}`;
    // Importa el servidor y lo inicia manualmente para pruebas
    const { start } = await import('../src/server.js');
    await start();
    // Espera breve para levantar
    await new Promise(r => setTimeout(r, 500));
  });

  test('GET /metrics debe responder cuando métricas están habilitadas', async () => {
    const res = await request(serverUrl).get('/metrics');
    expect(res.status).toBe(200);
    expect(res.text).toContain('http_requests_total');
  });

  test('WebSocket /comments requiere token y acepta válido', async () => {
    // Conexión sin token debe cerrarse
    await new Promise((resolve) => {
  const ws = new WebSocket(`ws://localhost:${process.env.PORT}/comments`);
      ws.on('close', (code) => {
        expect([1008, 1011]).toContain(code);
        resolve();
      });
    });

    // Con token válido debe conectar y recibir welcome
    const token = generarToken({ usuario_id: 9999, rol: 'visualizador', nombre: 'Test' });
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://localhost:${process.env.PORT}/comments?token=${token}`);
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'welcome') {
          ws.close();
          resolve();
        }
      });
      ws.on('error', reject);
    });
  });

  afterAll(async () => {
    // No cerramos el server aquí, ya que jest finalizará el proceso de prueba
  });
});

