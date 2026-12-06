const app = require('./app');

const PORT = process.env.PORT || 3000;

const server = app.listen(PORT, () => {
  console.log(`Gestor de tareas escuchando en el puerto ${PORT}`);
});

// Apagado ordenado para que Kubernetes pueda reiniciar el pod sin cortar peticiones
process.on('SIGTERM', () => {
  console.log('SIGTERM recibido, cerrando servidor...');
  server.close(() => process.exit(0));
});
