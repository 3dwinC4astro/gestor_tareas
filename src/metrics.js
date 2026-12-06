const client = require('prom-client');

const register = new client.Registry();
register.setDefaultLabels({ app: 'gestor-tareas' });
client.collectDefaultMetrics({ register });

const httpRequests = new client.Counter({
  name: 'http_requests_total',
  help: 'Total de peticiones HTTP recibidas',
  labelNames: ['method', 'route', 'status'],
  registers: [register],
});

const httpDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duración de las peticiones HTTP en segundos',
  labelNames: ['method', 'route', 'status'],
  buckets: [0.005, 0.01, 0.05, 0.1, 0.3, 0.5, 1, 2],
  registers: [register],
});

const tareasTotal = new client.Gauge({
  name: 'gestor_tareas_total',
  help: 'Número de tareas por estado',
  labelNames: ['estado'],
  registers: [register],
});

module.exports = { register, httpRequests, httpDuration, tareasTotal };
