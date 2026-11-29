const pool = require('../config/db');

async function ejecutarEnTransaccion(trabajo) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const resultado = await trabajo(db);
    await db.query('COMMIT');
    return resultado;
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}

async function listar({ estado }) {
  const { rows } = await pool.query(
    `SELECT l.id_labor AS id,
            l.id_solicitud AS solicitud_id,
            TO_CHAR(l.fecha_programada, 'YYYY-MM-DD') AS fecha_programada,
            TO_CHAR(l.hora_programada, 'HH24:MI') AS hora_programada,
            l.estado_labor AS estado,
            l.observaciones,
            c.nombre_completo AS cliente,
            f.nombre_predio AS predio,
            sv.nombre_servicio AS servicio,
            COUNT(le.id_empleado)::int AS total_empleados,
            COALESCE(STRING_AGG(e.nombre_completo, ', ' ORDER BY e.nombre_completo), '') AS cuadrilla
       FROM labores l
       JOIN solicitudes s ON s.id_solicitud = l.id_solicitud
       JOIN usuarios c ON c.id_usuario = s.id_cliente
       JOIN fincas f ON f.id_finca = s.id_finca
       JOIN servicios sv ON sv.id_servicio = s.id_servicio
       LEFT JOIN labor_empleado le ON le.id_labor = l.id_labor
       LEFT JOIN usuarios e ON e.id_usuario = le.id_empleado
      WHERE (
        $1::text IS NULL
        OR $1::text = 'TODOS'
        OR ($1::text = 'ACTIVAS' AND l.estado_labor IN ('PENDIENTE', 'EN PROCESO'))
        OR l.estado_labor = $1::text
      )
      GROUP BY l.id_labor, c.nombre_completo, f.nombre_predio, sv.nombre_servicio
      ORDER BY CASE l.estado_labor
                 WHEN 'EN PROCESO' THEN 1
                 WHEN 'PENDIENTE' THEN 2
                 WHEN 'COMPLETADA' THEN 3
                 ELSE 4
               END,
               l.fecha_programada ASC,
               l.hora_programada ASC,
               l.id_labor DESC`,
    [estado]
  );
  return rows;
}

async function listarSolicitudesProgramables() {
  const { rows } = await pool.query(
    `SELECT s.id_solicitud AS id,
            s.estado_solicitud AS estado,
            TO_CHAR(s.fecha_esperada, 'YYYY-MM-DD') AS fecha_deseada,
            s.detalles_adicionales AS detalles,
            c.nombre_completo AS cliente,
            f.nombre_predio AS predio,
            f.ubicacion,
            sv.nombre_servicio AS servicio
       FROM solicitudes s
       JOIN usuarios c ON c.id_usuario = s.id_cliente
       JOIN fincas f ON f.id_finca = s.id_finca
       JOIN servicios sv ON sv.id_servicio = s.id_servicio
      WHERE s.estado_solicitud IN ('APROBADA', 'PENDIENTE')
        AND NOT EXISTS (
          SELECT 1
            FROM labores l
           WHERE l.id_solicitud = s.id_solicitud
             AND l.estado_labor <> 'CANCELADA'
        )
      ORDER BY CASE WHEN s.estado_solicitud = 'APROBADA' THEN 1 ELSE 2 END,
               s.fecha_esperada ASC,
               s.id_solicitud DESC`
  );
  return rows;
}

async function buscarPorId(id) {
  const { rows } = await pool.query(
    `SELECT l.id_labor AS id,
            l.id_solicitud AS solicitud_id,
            TO_CHAR(l.fecha_programada, 'YYYY-MM-DD') AS fecha_programada,
            TO_CHAR(l.hora_programada, 'HH24:MI') AS hora_programada,
            l.estado_labor AS estado,
            COALESCE(l.observaciones, '') AS observaciones,
            TO_CHAR(l.fecha_creacion AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD HH24:MI') AS creada,
            TO_CHAR(l.fecha_inicio AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD HH24:MI') AS iniciada,
            TO_CHAR(l.fecha_completada AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD HH24:MI') AS completada,
            s.estado_solicitud AS estado_solicitud,
            TO_CHAR(s.fecha_esperada, 'YYYY-MM-DD') AS fecha_deseada,
            c.id_usuario AS cliente_id,
            c.nombre_completo AS cliente,
            c.telefono AS cliente_telefono,
            f.nombre_predio AS predio,
            f.ubicacion,
            f.hectareas AS area_hectareas,
            sv.nombre_servicio AS servicio
       FROM labores l
       JOIN solicitudes s ON s.id_solicitud = l.id_solicitud
       JOIN usuarios c ON c.id_usuario = s.id_cliente
       JOIN fincas f ON f.id_finca = s.id_finca
       JOIN servicios sv ON sv.id_servicio = s.id_servicio
      WHERE l.id_labor = $1`,
    [id]
  );
  return rows[0] || null;
}

async function buscarPorSolicitud(solicitudId) {
  const { rows } = await pool.query(
    `SELECT l.id_labor AS id,
            TO_CHAR(l.fecha_programada, 'YYYY-MM-DD') AS fecha_programada,
            TO_CHAR(l.hora_programada, 'HH24:MI') AS hora_programada,
            l.estado_labor AS estado,
            COALESCE(l.observaciones, '') AS observaciones,
            TO_CHAR(l.fecha_creacion AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD HH24:MI') AS creada,
            TO_CHAR(l.fecha_inicio AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD HH24:MI') AS iniciada,
            TO_CHAR(l.fecha_completada AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD HH24:MI') AS completada,
            COUNT(le.id_empleado)::int AS total_empleados,
            COALESCE(STRING_AGG(e.nombre_completo, ', ' ORDER BY e.nombre_completo), '') AS cuadrilla
       FROM labores l
       LEFT JOIN labor_empleado le ON le.id_labor = l.id_labor
       LEFT JOIN usuarios e ON e.id_usuario = le.id_empleado
      WHERE l.id_solicitud = $1
      GROUP BY l.id_labor
      ORDER BY l.id_labor DESC`,
    [solicitudId]
  );
  return rows;
}

async function listarCuadrilla(laborId) {
  const { rows } = await pool.query(
    `SELECT u.id_usuario AS id,
            u.nombre_completo AS nombre,
            u.correo,
            u.telefono,
            u.es_supervisor,
            (u.estado = 'ACTIVO') AS activo
       FROM labor_empleado le
       JOIN usuarios u ON u.id_usuario = le.id_empleado
      WHERE le.id_labor = $1
      ORDER BY u.es_supervisor DESC, u.nombre_completo`,
    [laborId]
  );
  return rows;
}

async function listarEmpleadosActivos() {
  const { rows } = await pool.query(
    `SELECT id_usuario AS id,
            nombre_completo AS nombre,
            correo,
            telefono,
            es_supervisor
       FROM usuarios
      WHERE rol = 'EMPLEADO' AND estado = 'ACTIVO'
      ORDER BY es_supervisor DESC, nombre_completo`
  );
  return rows;
}

/* ---------- Consultas del portal móvil de empleados (RF09 y RF10) ---------- */

async function listarPorEmpleado(empleadoId, { estado }) {
  const { rows } = await pool.query(
    `SELECT l.id_labor AS id,
            l.id_solicitud AS solicitud_id,
            TO_CHAR(l.fecha_programada, 'YYYY-MM-DD') AS fecha_programada,
            TO_CHAR(l.hora_programada, 'HH24:MI') AS hora_programada,
            l.estado_labor AS estado,
            COALESCE(l.observaciones, '') AS observaciones,
            (l.fecha_programada = (NOW() AT TIME ZONE 'America/Bogota')::date) AS es_hoy,
            c.nombre_completo AS cliente,
            f.nombre_predio AS predio,
            f.ubicacion,
            f.hectareas AS area_hectareas,
            sv.nombre_servicio AS servicio,
            (SELECT COUNT(*)::int FROM labor_empleado x WHERE x.id_labor = l.id_labor) AS total_empleados
       FROM labor_empleado le
       JOIN labores l ON l.id_labor = le.id_labor
       JOIN solicitudes s ON s.id_solicitud = l.id_solicitud
       JOIN usuarios c ON c.id_usuario = s.id_cliente
       JOIN fincas f ON f.id_finca = s.id_finca
       JOIN servicios sv ON sv.id_servicio = s.id_servicio
      WHERE le.id_empleado = $1
        AND (
          $2::text = 'TODOS'
          OR ($2::text = 'ACTIVAS' AND l.estado_labor IN ('PENDIENTE', 'EN PROCESO'))
          OR l.estado_labor = $2::text
        )
      ORDER BY CASE l.estado_labor
                 WHEN 'EN PROCESO' THEN 1
                 WHEN 'PENDIENTE' THEN 2
                 WHEN 'COMPLETADA' THEN 3
                 ELSE 4
               END,
               l.fecha_programada ASC,
               l.hora_programada ASC,
               l.id_labor DESC`,
    [empleadoId, estado]
  );
  return rows;
}

async function listarPorEquipoSupervisor(supervisorId) {
  const { rows } = await pool.query(
    `SELECT l.id_labor AS id,
            TO_CHAR(l.fecha_programada, 'YYYY-MM-DD') AS fecha_programada,
            TO_CHAR(l.hora_programada, 'HH24:MI') AS hora_programada,
            l.estado_labor AS estado,
            f.nombre_predio AS predio,
            sv.nombre_servicio AS servicio,
            STRING_AGG(DISTINCT u.nombre_completo, ', ' ORDER BY u.nombre_completo) AS integrantes
       FROM supervisor_empleado se
       JOIN usuarios u ON u.id_usuario = se.id_empleado
       JOIN labor_empleado le ON le.id_empleado = se.id_empleado
       JOIN labores l ON l.id_labor = le.id_labor
       JOIN solicitudes s ON s.id_solicitud = l.id_solicitud
       JOIN fincas f ON f.id_finca = s.id_finca
       JOIN servicios sv ON sv.id_servicio = s.id_servicio
      WHERE se.id_supervisor = $1
        AND l.estado_labor IN ('PENDIENTE', 'EN PROCESO')
      GROUP BY l.id_labor, f.nombre_predio, sv.nombre_servicio
      ORDER BY CASE l.estado_labor WHEN 'EN PROCESO' THEN 1 ELSE 2 END,
               l.fecha_programada ASC,
               l.hora_programada ASC`,
    [supervisorId]
  );
  return rows;
}

async function buscarPorIdYEmpleado(laborId, empleadoId) {
  const { rows } = await pool.query(
    `SELECT l.id_labor AS id,
            l.id_solicitud AS solicitud_id,
            TO_CHAR(l.fecha_programada, 'YYYY-MM-DD') AS fecha_programada,
            TO_CHAR(l.hora_programada, 'HH24:MI') AS hora_programada,
            l.estado_labor AS estado,
            COALESCE(l.observaciones, '') AS observaciones,
            TO_CHAR(l.fecha_creacion AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD HH24:MI') AS creada,
            TO_CHAR(l.fecha_inicio AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD HH24:MI') AS iniciada,
            TO_CHAR(l.fecha_completada AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD HH24:MI') AS completada,
            c.nombre_completo AS cliente,
            c.telefono AS cliente_telefono,
            f.nombre_predio AS predio,
            f.ubicacion,
            f.hectareas AS area_hectareas,
            sv.nombre_servicio AS servicio
       FROM labor_empleado le
       JOIN labores l ON l.id_labor = le.id_labor
       JOIN solicitudes s ON s.id_solicitud = l.id_solicitud
       JOIN usuarios c ON c.id_usuario = s.id_cliente
       JOIN fincas f ON f.id_finca = s.id_finca
       JOIN servicios sv ON sv.id_servicio = s.id_servicio
      WHERE l.id_labor = $1 AND le.id_empleado = $2`,
    [laborId, empleadoId]
  );
  return rows[0] || null;
}

async function listarNovedades(laborId) {
  const { rows } = await pool.query(
    `SELECT n.id_novedad AS id,
            n.comentario,
            u.nombre_completo AS autor,
            u.es_supervisor,
            TO_CHAR(n.fecha_registro AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD HH24:MI') AS registrada
       FROM labor_novedades n
       JOIN usuarios u ON u.id_usuario = n.id_empleado
      WHERE n.id_labor = $1
      ORDER BY n.id_novedad DESC`,
    [laborId]
  );
  return rows;
}

/* ---------- Consultas transaccionales (invocadas desde labores.service.js) ---------- */

async function bloquearSolicitud(db, solicitudId) {
  const { rows } = await db.query(
    `SELECT id_solicitud AS id,
            estado_solicitud AS estado,
            TO_CHAR(fecha_esperada, 'YYYY-MM-DD') AS fecha_esperada
       FROM solicitudes
      WHERE id_solicitud = $1
        FOR UPDATE`,
    [solicitudId]
  );
  return rows[0] || null;
}

async function existeLaborActivaParaSolicitud(db, solicitudId) {
  const { rowCount } = await db.query(
    `SELECT 1
       FROM labores
      WHERE id_solicitud = $1 AND estado_labor <> 'CANCELADA'
      LIMIT 1`,
    [solicitudId]
  );
  return rowCount > 0;
}

async function registrarHistorialAprobacion(db, { solicitudId, adminId, accion, fechaAnterior, fechaNueva }) {
  await db.query(
    `UPDATE solicitudes
        SET estado_solicitud = 'APROBADA',
            fecha_esperada = $2::date
      WHERE id_solicitud = $1`,
    [solicitudId, fechaNueva]
  );
  await db.query(
    `INSERT INTO solicitud_historial (id_solicitud, id_admin, accion, fecha_anterior, fecha_nueva)
     VALUES ($1, $2, $3, $4::date, $5::date)`,
    [solicitudId, adminId, accion, fechaAnterior, fechaNueva]
  );
}

async function validarFechaEnServidor(db, fecha) {
  const { rows } = await db.query(
    "SELECT ($1::date >= (NOW() AT TIME ZONE 'America/Bogota')::date) AS vigente",
    [fecha]
  );
  return Boolean(rows[0] && rows[0].vigente);
}

async function contarEmpleadosActivosValidos(db, empleadoIds) {
  const { rows } = await db.query(
    `SELECT COUNT(*)::int AS total
       FROM usuarios
      WHERE id_usuario = ANY($1::int[])
        AND rol = 'EMPLEADO'
        AND estado = 'ACTIVO'`,
    [empleadoIds]
  );
  return rows[0].total;
}

async function listarIdsCuadrillaEnTx(db, laborId) {
  const { rows } = await db.query(
    'SELECT id_empleado AS id FROM labor_empleado WHERE id_labor = $1',
    [laborId]
  );
  return rows.map((r) => r.id);
}

async function buscarConflictosEmpleadosEnFecha(db, { empleadoIds, fecha, excluirLaborId = null }) {
  if (!Array.isArray(empleadoIds) || empleadoIds.length === 0) return [];
  const { rows } = await db.query(
    `SELECT DISTINCT u.id_usuario AS empleado_id,
                     u.nombre_completo AS empleado_nombre,
                     TO_CHAR(l.fecha_programada, 'YYYY-MM-DD') AS fecha_programada,
                     l.id_labor AS labor_id,
                     l.estado_labor AS estado
       FROM labor_empleado le
       JOIN labores l ON l.id_labor = le.id_labor
       JOIN usuarios u ON u.id_usuario = le.id_empleado
      WHERE le.id_empleado = ANY($1::int[])
        AND l.fecha_programada = $2::date
        AND l.estado_labor <> 'CANCELADA'
        AND ($3::int IS NULL OR l.id_labor <> $3::int)
      ORDER BY u.nombre_completo ASC, l.id_labor ASC`,
    [empleadoIds, fecha, excluirLaborId]
  );
  return rows;
}

async function insertarLabor(db, { solicitudId, fecha, hora, observaciones }) {
  const { rows } = await db.query(
    `INSERT INTO labores (id_solicitud, fecha_programada, hora_programada, estado_labor, observaciones)
     VALUES ($1, $2::date, $3::time, 'PENDIENTE', $4)
     RETURNING id_labor AS id`,
    [solicitudId, fecha, hora, observaciones || null]
  );
  return rows[0].id;
}

async function reemplazarCuadrilla(db, laborId, empleadoIds) {
  await db.query('DELETE FROM labor_empleado WHERE id_labor = $1', [laborId]);
  await db.query(
    `INSERT INTO labor_empleado (id_labor, id_empleado)
     SELECT $1, UNNEST($2::int[])
     ON CONFLICT (id_labor, id_empleado) DO NOTHING`,
    [laborId, empleadoIds]
  );
}

async function bloquearLabor(db, laborId) {
  const { rows } = await db.query(
    `SELECT id_labor AS id,
            id_solicitud AS solicitud_id,
            estado_labor AS estado,
            TO_CHAR(fecha_programada, 'YYYY-MM-DD') AS fecha_programada
       FROM labores
      WHERE id_labor = $1
        FOR UPDATE`,
    [laborId]
  );
  return rows[0] || null;
}

async function actualizarProgramacion(db, { laborId, fecha, hora, observaciones }) {
  await db.query(
    `UPDATE labores
        SET fecha_programada = $2::date,
            hora_programada = $3::time,
            observaciones = $4
      WHERE id_labor = $1`,
    [laborId, fecha, hora, observaciones || null]
  );
}

async function cancelarLabor(db, { laborId, motivo }) {
  await db.query(
    `UPDATE labores
        SET estado_labor = 'CANCELADA',
            observaciones = $2
      WHERE id_labor = $1`,
    [laborId, motivo]
  );
}

async function bloquearLaborDeEmpleado(db, laborId, empleadoId) {
  const { rows } = await db.query(
    `SELECT l.id_labor AS id, l.estado_labor AS estado
       FROM labores l
       JOIN labor_empleado le ON le.id_labor = l.id_labor
      WHERE l.id_labor = $1 AND le.id_empleado = $2
        FOR UPDATE OF l`,
    [laborId, empleadoId]
  );
  return rows[0] || null;
}

async function iniciarLaborEnCampo(db, laborId) {
  await db.query(
    `UPDATE labores
        SET estado_labor = 'EN PROCESO',
            fecha_inicio = COALESCE(fecha_inicio, NOW())
      WHERE id_labor = $1`,
    [laborId]
  );
}

async function finalizarLaborEnCampo(db, laborId) {
  await db.query(
    `UPDATE labores
        SET estado_labor = 'COMPLETADA',
            fecha_completada = NOW()
      WHERE id_labor = $1`,
    [laborId]
  );
}

async function insertarNovedad(db, { laborId, empleadoId, comentario }) {
  await db.query(
    `INSERT INTO labor_novedades (id_labor, id_empleado, comentario)
     VALUES ($1, $2, $3)`,
    [laborId, empleadoId, comentario]
  );
}

module.exports = {
  ejecutarEnTransaccion,
  listar,
  listarSolicitudesProgramables,
  buscarPorId,
  buscarPorSolicitud,
  listarCuadrilla,
  listarEmpleadosActivos,
  listarPorEmpleado,
  listarPorEquipoSupervisor,
  buscarPorIdYEmpleado,
  listarNovedades,
  bloquearSolicitud,
  existeLaborActivaParaSolicitud,
  registrarHistorialAprobacion,
  validarFechaEnServidor,
  contarEmpleadosActivosValidos,
  listarIdsCuadrillaEnTx,
  buscarConflictosEmpleadosEnFecha,
  insertarLabor,
  reemplazarCuadrilla,
  bloquearLabor,
  actualizarProgramacion,
  cancelarLabor,
  bloquearLaborDeEmpleado,
  iniciarLaborEnCampo,
  finalizarLaborEnCampo,
  insertarNovedad
};
