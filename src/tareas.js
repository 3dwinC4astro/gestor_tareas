// Almacenamiento en memoria (suficiente para el laboratorio)
let tareas = [];
let siguienteId = 1;

function listar() {
  return tareas;
}

function obtener(id) {
  return tareas.find((t) => t.id === Number(id));
}

function crear(titulo) {
  const tarea = { id: siguienteId++, titulo, completada: false, creada: new Date().toISOString() };
  tareas.push(tarea);
  return tarea;
}

function actualizar(id, cambios) {
  const tarea = obtener(id);
  if (!tarea) return null;
  if (cambios.titulo !== undefined) tarea.titulo = cambios.titulo;
  if (cambios.completada !== undefined) tarea.completada = cambios.completada;
  return tarea;
}

function eliminar(id) {
  const antes = tareas.length;
  tareas = tareas.filter((t) => t.id !== Number(id));
  return tareas.length < antes;
}

function contar(completada) {
  return tareas.filter((t) => t.completada === completada).length;
}

function reiniciar() {
  tareas = [];
  siguienteId = 1;
}

module.exports = { listar, obtener, crear, actualizar, eliminar, contar, reiniciar };
