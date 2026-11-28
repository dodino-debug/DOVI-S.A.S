const pool = require('../config/db');

async function buscarPorId(id) {
  const { rows } = await pool.query(
    `SELECT s.id_solicitud AS id, s.estado_solicitud AS estado,
            s.detalles_adicionales AS detalles, s.nota_admin,
            TO_CHAR(s.fecha_esperada, 'YYYY-MM-DD') AS fecha_deseada,
            TO_CHAR(s.fecha_creacion AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD HH24:MI') AS creada,
            c.nombre_completo AS cliente, f.nombre_predio AS predio, f.ubicacion,
            sv.nombre_servicio AS servicio
       FROM solicitudes s
       JOIN usuarios  c  ON c.id_usuario   = s.id_cliente
       JOIN fincas    f  ON f.id_finca     = s.id_finca
       JOIN servicios sv ON sv.id_servicio = s.id_servicio
      WHERE s.id_solicitud = $1`,
    [id]
  );
  return rows[0] || null;
}

async function buscarDetallePorCliente(id, clienteId) {
  const { rows } = await pool.query(
    `SELECT s.id_solicitud AS id, s.estado_solicitud AS estado,
            s.detalles_adicionales AS detalles, s.nota_admin,
            TO_CHAR(s.fecha_esperada, 'YYYY-MM-DD') AS fecha_deseada,
            TO_CHAR(s.fecha_creacion AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD HH24:MI') AS creada,
            f.nombre_predio AS predio, f.ubicacion, f.hectareas AS area_hectareas,
            sv.nombre_servicio AS servicio
       FROM solicitudes s
       JOIN fincas    f  ON f.id_finca     = s.id_finca
       JOIN servicios sv ON sv.id_servicio = s.id_servicio
      WHERE s.id_solicitud = $1 AND s.id_cliente = $2`,
    [id, clienteId]
  );
  return rows[0] || null;
}

async function listarPorCliente(clienteId) {
  const { rows } = await pool.query(
    `SELECT s.id_solicitud AS id, s.estado_solicitud AS estado, s.nota_admin,
            TO_CHAR(s.fecha_esperada, 'YYYY-MM-DD') AS fecha_deseada,
            f.nombre_predio AS predio, sv.nombre_servicio AS servicio,
            l.id_labor AS labor_id,
            l.estado_labor AS estado_labor,
            TO_CHAR(l.fecha_programada, 'YYYY-MM-DD') AS fecha_programada,
            TO_CHAR(l.hora_programada, 'HH24:MI') AS hora_programada
       FROM solicitudes s
       JOIN fincas f ON f.id_finca = s.id_finca
       JOIN servicios sv ON sv.id_servicio = s.id_servicio
       LEFT JOIN LATERAL (
         SELECT id_labor, estado_labor, fecha_programada, hora_programada
           FROM labores
          WHERE id_solicitud = s.id_solicitud
          ORDER BY (estado_labor <> 'CANCELADA') DESC, id_labor DESC
          LIMIT 1
       ) l ON TRUE
      WHERE s.id_cliente = $1
      ORDER BY s.fecha_creacion DESC, s.id_solicitud DESC`,
    [clienteId]
  );
  return rows;
}

async function listarHistorialCompletadoPorCliente(clienteId) {
  const { rows } = await pool.query(
    `SELECT l.id_labor AS labor_id,
            s.id_solicitud AS solicitud_id,
            TO_CHAR(l.fecha_programada, 'YYYY-MM-DD') AS fecha_programada,
            TO_CHAR(l.hora_programada, 'HH24:MI') AS hora_programada,
            TO_CHAR(l.fecha_inicio AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD HH24:MI') AS iniciada,
            TO_CHAR(l.fecha_completada AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD HH24:MI') AS completada,
            f.nombre_predio AS predio,
            sv.nombre_servicio AS servicio,
            COALESCE(STRING_AGG(DISTINCT e.nombre_completo, ', ' ORDER BY e.nombre_completo), '') AS cuadrilla,
            (SELECT COUNT(*)::int FROM labor_novedades n WHERE n.id_labor = l.id_labor) AS total_novedades
       FROM labores l
       JOIN solicitudes s ON s.id_solicitud = l.id_solicitud
       JOIN fincas f ON f.id_finca = s.id_finca
       JOIN servicios sv ON sv.id_servicio = s.id_servicio
       LEFT JOIN labor_empleado le ON le.id_labor = l.id_labor
       LEFT JOIN usuarios e ON e.id_usuario = le.id_empleado
      WHERE s.id_cliente = $1 AND l.estado_labor = 'COMPLETADA'
      GROUP BY l.id_labor, s.id_solicitud, f.nombre_predio, sv.nombre_servicio
      ORDER BY l.fecha_completada DESC NULLS LAST, l.fecha_programada DESC, l.id_labor DESC`,
    [clienteId]
  );
  return rows;
}

async function crearPendiente(clienteId, { predio, servicio, fecha, detalles }) {
  const { rows } = await pool.query(
    `INSERT INTO solicitudes (id_cliente, id_finca, id_servicio, fecha_esperada, detalles_adicionales)
     SELECT u.id_usuario, f.id_finca, sv.id_servicio, $4::date, $5
       FROM fincas f
       JOIN usuarios u ON u.id_usuario = f.id_cliente
       JOIN servicios sv ON sv.id_servicio = $3
      WHERE u.id_usuario = $1 AND u.rol = 'CLIENTE' AND u.estado = 'ACTIVO'
        AND f.id_finca = $2 AND f.estado = 'ACTIVO' AND sv.estado = 'ACTIVO'
        AND $4::date >= (NOW() AT TIME ZONE 'America/Bogota')::date
      FOR SHARE OF u, f, sv
     RETURNING id_solicitud AS id`,
    [clienteId, predio, servicio, fecha, detalles || null]
  );
  return rows[0] ? rows[0].id : null;
}

async function listarHistorial(id) {
  const { rows } = await pool.query(
    `SELECT accion,
            TO_CHAR(fecha_anterior, 'YYYY-MM-DD') AS fecha_anterior,
            TO_CHAR(fecha_nueva, 'YYYY-MM-DD') AS fecha_nueva,
            TO_CHAR(fecha_registro AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD HH24:MI') AS registrada
       FROM solicitud_historial
      WHERE id_solicitud = $1
      ORDER BY id_historial DESC`,
    [id]
  );
  return rows;
}

async function resolver(id, adminId, accion, { fecha, motivo }) {
  const { rowCount } = await pool.query(
    `WITH pendiente AS (
       SELECT id_solicitud, fecha_esperada
         FROM solicitudes
        WHERE id_solicitud = $1 AND estado_solicitud = 'PENDIENTE'
          AND ($3 <> 'REAGENDADA' OR (
            $4::date <> fecha_esperada
            AND $4::date >= (NOW() AT TIME ZONE 'America/Bogota')::date
          ))
        FOR UPDATE
     ), resuelta AS (
       UPDATE solicitudes s
          SET estado_solicitud = CASE WHEN $3 = 'RECHAZADA' THEN 'RECHAZADA' ELSE 'APROBADA' END,
              fecha_esperada = COALESCE($4::date, p.fecha_esperada),
              nota_admin = $5
         FROM pendiente p
        WHERE s.id_solicitud = p.id_solicitud
       RETURNING s.id_solicitud, p.fecha_esperada AS fecha_anterior, s.fecha_esperada AS fecha_nueva
     )
     INSERT INTO solicitud_historial (id_solicitud, id_admin, accion, fecha_anterior, fecha_nueva)
     SELECT id_solicitud, $2, $3, fecha_anterior, fecha_nueva FROM resuelta`,
    [id, adminId, accion, fecha, motivo]
  );
  return rowCount > 0;
}

module.exports = {
  buscarPorId,
  buscarDetallePorCliente,
  listarPorCliente,
  listarHistorialCompletadoPorCliente,
  crearPendiente,
  listarHistorial,
  resolver
};
