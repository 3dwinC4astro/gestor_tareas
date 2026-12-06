const express = require('express');
const path = require('path');
const { register, httpRequests, httpDuration, tareasTotal } = require('./metrics');
const tareas = require('./tareas');

const app = express();
app.disable('x-powered-by');
app.use(express.json());

// Middleware que mide cada petición para Prometheus
app.use((req, res, next) => {
  const fin = httpDuration.startTimer();
  res.on('finish', () => {
    const ruta = req.route ? req.baseUrl + req.route.path : req.path;
    const etiquetas = { method: req.method, route: ruta, status: res.statusCode };
    httpRequests.inc(etiquetas);
    fin(etiquetas);
  });
  next();
});

app.use(express.static(path.join(__dirname, '..', 'public')));

app.get('/health', (req, res) => {
  res.json({ status: 'ok', version: process.env.APP_VERSION || 'dev' });
});

app.get('/metrics', async (req, res) => {
  tareasTotal.set({ estado: 'pendiente' }, tareas.contar(false));
  tareasTotal.set({ estado: 'completada' }, tareas.contar(true));
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
});

app.get('/api/tareas', (req, res) => {
  res.json(tareas.listar());
});

app.get('/api/tareas/:id', (req, res) => {
  const tarea = tareas.obtener(req.params.id);
  if (!tarea) return res.status(404).json({ error: 'Tarea no encontrada' });
  res.json(tarea);
});

app.post('/api/tareas', (req, res) => {
  const { titulo } = req.body || {};
  if (typeof titulo !== 'string' || titulo.trim() === '') {
    return res.status(400).json({ error: 'El título es obligatorio' });
  }
  if (titulo.length > 200) {
    return res.status(400).json({ error: 'El título no puede tener más de 200 caracteres' });
  }
  res.status(201).json(tareas.crear(titulo.trim()));
});

app.put('/api/tareas/:id', (req, res) => {
  const { titulo, completada } = req.body || {};
  if (titulo !== undefined && (typeof titulo !== 'string' || titulo.trim() === '' || titulo.length > 200)) {
    return res.status(400).json({ error: 'Título inválido' });
  }
  if (completada !== undefined && typeof completada !== 'boolean') {
    return res.status(400).json({ error: 'completada debe ser true o false' });
  }
  const tarea = tareas.actualizar(req.params.id, { titulo: titulo && titulo.trim(), completada });
  if (!tarea) return res.status(404).json({ error: 'Tarea no encontrada' });
  res.json(tarea);
});

app.delete('/api/tareas/:id', (req, res) => {
  if (!tareas.eliminar(req.params.id)) return res.status(404).json({ error: 'Tarea no encontrada' });
  res.status(204).end();
});

module.exports = app;
