const request = require('supertest');
const app = require('../src/app');
const tareas = require('../src/tareas');

beforeEach(() => tareas.reiniciar());

describe('Salud y métricas', () => {
  test('GET /health responde ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  test('GET /metrics expone métricas de Prometheus', async () => {
    await request(app).get('/api/tareas');
    const res = await request(app).get('/metrics');
    expect(res.status).toBe(200);
    expect(res.text).toContain('http_requests_total');
    expect(res.text).toContain('gestor_tareas_total');
  });
});

describe('API de tareas', () => {
  test('lista vacía al inicio', async () => {
    const res = await request(app).get('/api/tareas');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  test('crea una tarea', async () => {
    const res = await request(app).post('/api/tareas').send({ titulo: '  Estudiar DevOps  ' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ id: 1, titulo: 'Estudiar DevOps', completada: false });
  });

  test('rechaza una tarea sin título', async () => {
    const res = await request(app).post('/api/tareas').send({});
    expect(res.status).toBe(400);
  });

  test('rechaza un título demasiado largo', async () => {
    const res = await request(app).post('/api/tareas').send({ titulo: 'x'.repeat(201) });
    expect(res.status).toBe(400);
  });

  test('obtiene una tarea por id', async () => {
    await request(app).post('/api/tareas').send({ titulo: 'Leer' });
    const res = await request(app).get('/api/tareas/1');
    expect(res.status).toBe(200);
    expect(res.body.titulo).toBe('Leer');
  });

  test('devuelve 404 si la tarea no existe', async () => {
    expect((await request(app).get('/api/tareas/99')).status).toBe(404);
    expect((await request(app).put('/api/tareas/99').send({ completada: true })).status).toBe(404);
    expect((await request(app).delete('/api/tareas/99')).status).toBe(404);
  });

  test('marca una tarea como completada y cambia el título', async () => {
    await request(app).post('/api/tareas').send({ titulo: 'Practicar' });
    const res = await request(app).put('/api/tareas/1').send({ titulo: 'Practicar K8s', completada: true });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ titulo: 'Practicar K8s', completada: true });
  });

  test('valida los datos al actualizar', async () => {
    await request(app).post('/api/tareas').send({ titulo: 'Algo' });
    expect((await request(app).put('/api/tareas/1').send({ completada: 'si' })).status).toBe(400);
    expect((await request(app).put('/api/tareas/1').send({ titulo: '' })).status).toBe(400);
  });

  test('elimina una tarea', async () => {
    await request(app).post('/api/tareas').send({ titulo: 'Borrar' });
    const res = await request(app).delete('/api/tareas/1');
    expect(res.status).toBe(204);
    expect((await request(app).get('/api/tareas')).body).toHaveLength(0);
  });
});
