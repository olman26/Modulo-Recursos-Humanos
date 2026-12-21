/**
 * Gestión de sesiones en memoria
 * Almacena las sesiones de usuarios autenticados
 */
 
const sessions = {};
 
/**
 * Crear una nueva sesión
 * @param {number} id_usuario - ID del usuario
 * @param {string} nombre_usuario - Nombre del usuario
 * @param {number[]} permisos - Array de option_ids que el usuario tiene
 * @returns {string} - ID de sesión (token)
 */
function crearSesion(id_usuario, nombre_usuario, permisos = []) {
  const sessionId = generateToken();
 
  sessions[sessionId] = {
    id_usuario,
    nombre_usuario,
    permisos: permisos || [],
    fecha_inicio: new Date(),
    ultimo_acceso: new Date()
  };
 
  return sessionId;
}
 
/**
 * Obtener información de una sesión
 * @param {string} sessionId - ID de sesión
 * @returns {object|null} - Datos de la sesión o null si no existe
 */
function obtenerSesion(sessionId) {
  if (!sessions[sessionId]) {
    return null;
  }
 
  const sesion = sessions[sessionId];
  sesion.ultimo_acceso = new Date();
 
  return sesion;
}
 
/**
 * Eliminar una sesión (logout)
 * @param {string} sessionId - ID de sesión
 */
function eliminarSesion(sessionId) {
  delete sessions[sessionId];
}
 
/**
 * Verificar si una sesión tiene un permiso específico
 * @param {string} sessionId - ID de sesión
 * @param {number} optionId - ID del permiso a verificar
 * @returns {boolean}
 */
function tienePermisoSesion(sessionId, optionId) {
  const sesion = obtenerSesion(sessionId);
 
  if (!sesion) {
    return false;
  }
 
  // Si tiene "Todos los permisos" (16), retorna true
  if (sesion.permisos.includes(16)) {
    return true;
  }
 
  // Si no, verifica el permiso específico
  return sesion.permisos.includes(optionId);
}
 
/**
 * Generar un token aleatorio
 * @returns {string}
 */
function generateToken() {
  return 'sess_' + Math.random().toString(36).substring(2, 15) +
         Math.random().toString(36).substring(2, 15);
}
 
module.exports = {
  crearSesion,
  obtenerSesion,
  eliminarSesion,
  tienePermisoSesion
};
 