const pool = require('../config/db');

async function obtenerCatalogosFiltros() {
  const [clientes, fincas, empleados] = await Promise.all([
    pool.query(
      `SELECT id_usuario AS id, nombre_completo AS nombre
         FROM usuarios
        WHERE rol = 'CLIENTE'
        ORDER BY nombre_completo`
    ),
    pool.query(
      `SELECT f.id_finca AS id, f.nombre_predio AS nombre, c.nombre_completo AS cliente
         FROM fincas f
         JOIN usuarios c ON c.id_usuario = f.id_cliente
        ORDER BY c.nombre_completo, f.nombre_predio`
    ),
    pool.query(
      `SELECT id_usuario AS id, nombre_completo AS nombre
         FROM usuarios
        WHERE rol = 'EMPLEADO'
        ORDER BY nombre_completo`
    )
  ]);

  return {
    clientes: clientes.rows,
    fincas: fincas.rows,
    empleados: empleados.rows
  };
}

async function consultarOperativo({ fechaDesde, fechaHasta, estado, clienteId, fincaId, empleadoId }) {
  const parametros = [
    fechaDesde || null,
    fechaHasta || null,
    estado || null,
    clienteId || null,
    fincaId || null,
    empleadoId || null
  ];

  const clausulaWhere = `
      WHERE ($1::date IS NULL OR l.fecha_programada >= $1::date)
        AND ($2::date IS NULL OR l.fecha_programada <= $2::date)
        AND ($3::text IS NULL OR l.estado_labor = $3::text)
        AND ($4::int IS NULL OR s.id_cliente = $4::int)
        AND ($5::int IS NULL OR s.id_finca = $5::int)
        AND ($6::int IS NULL OR EXISTS (
              SELECT 1 FROM labor_empleado fx
               WHERE fx.id_labor = l.id_labor AND fx.id_empleado = $6::int
            ))
  `;

  const [resumenRes, filasRes] = await Promise.all([
    pool.query(
      `SELECT COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE l.estado_labor = 'PENDIENTE')::int AS pendientes,
              COUNT(*) FILTER (WHERE l.estado_labor = 'EN PROCESO')::int AS en_proceso,
              COUNT(*) FILTER (WHERE l.estado_labor = 'COMPLETADA')::int AS completadas,
              COUNT(*) FILTER (WHERE l.estado_labor = 'CANCELADA')::int AS canceladas,
              COALESCE(SUM(f.hectareas) FILTER (WHERE l.estado_labor = 'COMPLETADA'), 0)::numeric(12,2) AS hectareas_completadas
         FROM labores l
         JOIN solicitudes s ON s.id_solicitud = l.id_solicitud
         JOIN fincas f ON f.id_finca = s.id_finca
        ${clausulaWhere}`,
      parametros
    ),
    pool.query(
      `SELECT l.id_labor AS id,
              l.id_solicitud AS solicitud_id,
              TO_CHAR(l.fecha_programada, 'YYYY-MM-DD') AS fecha_programada,
              TO_CHAR(l.hora_programada, 'HH24:MI') AS hora_programada,
              l.estado_labor AS estado,
              COALESCE(l.observaciones, '') AS observaciones,
              TO_CHAR(l.fecha_inicio AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD HH24:MI') AS iniciada,
              TO_CHAR(l.fecha_completada AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD HH24:MI') AS completada,
              c.nombre_completo AS cliente,
              f.nombre_predio AS predio,
              f.ubicacion,
              f.hectareas AS area_hectareas,
              sv.nombre_servicio AS servicio,
              COALESCE(STRING_AGG(DISTINCT e.nombre_completo, ', ' ORDER BY e.nombre_completo), '') AS cuadrilla,
              (SELECT COUNT(*)::int FROM labor_novedades n WHERE n.id_labor = l.id_labor) AS total_novedades
         FROM labores l
         JOIN solicitudes s ON s.id_solicitud = l.id_solicitud
         JOIN usuarios c ON c.id_usuario = s.id_cliente
         JOIN fincas f ON f.id_finca = s.id_finca
         JOIN servicios sv ON sv.id_servicio = s.id_servicio
         LEFT JOIN labor_empleado le ON le.id_labor = l.id_labor
         LEFT JOIN usuarios e ON e.id_usuario = le.id_empleado
        ${clausulaWhere}
        GROUP BY l.id_labor, s.id_solicitud, c.nombre_completo, f.nombre_predio, f.ubicacion, f.hectareas, sv.nombre_servicio
        ORDER BY l.fecha_programada DESC, l.hora_programada DESC, l.id_labor DESC`,
      parametros
    )
  ]);

  return {
    resumen: resumenRes.rows[0],
    registros: filasRes.rows
  };
}

module.exports = {
  obtenerCatalogosFiltros,
  consultarOperativo
};
