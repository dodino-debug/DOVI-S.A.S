const pool = require('../config/db');

async function crear({ usuarioId, tipo, titulo, mensaje, enlace = null }) {
  await pool.query(
    `INSERT INTO notificaciones (id_usuario, tipo, titulo, mensaje, enlace)
     VALUES ($1, $2, $3, $4, $5)`,
    [usuarioId, tipo, titulo.slice(0, 120), mensaje.slice(0, 255), enlace ? enlace.slice(0, 255) : null]
  );
}

async function contarNoLeidas(usuarioId) {
  const { rows } = await pool.query(
    'SELECT COUNT(*)::int AS total FROM notificaciones WHERE id_usuario = $1 AND leida = FALSE',
    [usuarioId]
  );
  return rows[0].total;
}

async function listarPorUsuario(usuarioId, limite = 40) {
  const { rows } = await pool.query(
    `SELECT id_notificacion AS id,
            tipo,
            titulo,
            mensaje,
            enlace,
            leida,
            TO_CHAR(fecha_creacion AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD HH24:MI') AS fecha
       FROM notificaciones
      WHERE id_usuario = $1
      ORDER BY leida ASC, id_notificacion DESC
      LIMIT $2`,
    [usuarioId, limite]
  );
  return rows;
}

async function marcarLeida(id, usuarioId) {
  const { rows } = await pool.query(
    `UPDATE notificaciones
        SET leida = TRUE
      WHERE id_notificacion = $1 AND id_usuario = $2
      RETURNING enlace`,
    [id, usuarioId]
  );
  return rows[0] || null;
}

async function marcarTodasLeidas(usuarioId) {
  await pool.query(
    'UPDATE notificaciones SET leida = TRUE WHERE id_usuario = $1 AND leida = FALSE',
    [usuarioId]
  );
}

async function listarAdminsActivos() {
  const { rows } = await pool.query(
    `SELECT id_usuario AS id, nombre_completo AS nombre, correo
       FROM usuarios
      WHERE rol = 'ADMINISTRADOR' AND estado = 'ACTIVO'`
  );
  return rows;
}

async function obtenerContextoSolicitud(solicitudId) {
  const { rows } = await pool.query(
    `SELECT s.id_solicitud AS id,
            s.estado_solicitud AS estado,
            TO_CHAR(s.fecha_esperada, 'YYYY-MM-DD') AS fecha_deseada,
            c.id_usuario AS cliente_id,
            c.nombre_completo AS cliente_nombre,
            c.correo AS cliente_correo,
            (c.estado = 'ACTIVO') AS cliente_activo,
            f.nombre_predio AS predio,
            sv.nombre_servicio AS servicio
       FROM solicitudes s
       JOIN usuarios c ON c.id_usuario = s.id_cliente
       JOIN fincas f ON f.id_finca = s.id_finca
       JOIN servicios sv ON sv.id_servicio = s.id_servicio
      WHERE s.id_solicitud = $1`,
    [solicitudId]
  );
  return rows[0] || null;
}

async function obtenerContextoLabor(laborId) {
  const [laborRes, cuadrillaRes] = await Promise.all([
    pool.query(
      `SELECT l.id_labor AS id,
              l.id_solicitud AS solicitud_id,
              l.estado_labor AS estado,
              TO_CHAR(l.fecha_programada, 'YYYY-MM-DD') AS fecha_programada,
              TO_CHAR(l.hora_programada, 'HH24:MI') AS hora_programada,
              c.id_usuario AS cliente_id,
              c.nombre_completo AS cliente_nombre,
              c.correo AS cliente_correo,
              (c.estado = 'ACTIVO') AS cliente_activo,
              f.nombre_predio AS predio,
              sv.nombre_servicio AS servicio
         FROM labores l
         JOIN solicitudes s ON s.id_solicitud = l.id_solicitud
         JOIN usuarios c ON c.id_usuario = s.id_cliente
         JOIN fincas f ON f.id_finca = s.id_finca
         JOIN servicios sv ON sv.id_servicio = s.id_servicio
        WHERE l.id_labor = $1`,
      [laborId]
    ),
    pool.query(
      `SELECT u.id_usuario AS id, u.nombre_completo AS nombre, u.correo
         FROM labor_empleado le
         JOIN usuarios u ON u.id_usuario = le.id_empleado
        WHERE le.id_labor = $1 AND u.estado = 'ACTIVO'`,
      [laborId]
    )
  ]);

  if (!laborRes.rows[0]) return null;
  return { ...laborRes.rows[0], cuadrilla: cuadrillaRes.rows };
}

module.exports = {
  crear,
  contarNoLeidas,
  listarPorUsuario,
  marcarLeida,
  marcarTodasLeidas,
  listarAdminsActivos,
  obtenerContextoSolicitud,
  obtenerContextoLabor
};
