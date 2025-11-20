import request from 'supertest';
import { describe, test, expect } from '@jest/globals';
import { app } from '../src/server.js';

describe('Rutas estáticas principales', () => {
  test('GET / responde con la pantalla de inicio', async () => {
    const res = await request(app).get('/');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/html/);
    expect(res.text).toContain('<html');
  });

  test('GET /dashboard responde con el dashboard', async () => {
    const res = await request(app).get('/dashboard');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/html/);
    expect(res.text).toContain('<html');
  });

  test('GET /dashboard/metrics mantiene la misma página', async () => {
    const res = await request(app).get('/dashboard/metrics');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/html/);
    expect(res.text).toContain('<html');
  });

  test('GET /ruta-secundaria usa fallback al login', async () => {
    const res = await request(app).get('/alguna-ruta');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/html/);
    expect(res.text).toContain('<html');
  });
});
