const pool = require('../config/db');

const SQL_RESUMEN = `
  SELECT
    (SELECT COUNT(*) FROM solicitudes WHERE estado_solicitud = 'PENDIENTE')::int AS pendientes,
    (SELECT COUNT(*) FROM labores
       WHERE estado_labor IN ('PENDIENTE', 'EN PROCESO'))::int AS labores_activas,
    (SELECT COUNT(*) FROM labores
       WHERE fecha_programada = (NOW() AT TIME ZONE 'America/Bogota')::date
         AND estado_labor IN ('PENDIENTE', 'EN PROCESO'))::int AS labores_hoy,
    (SELECT COUNT(*) FROM labores
       WHERE estado_labor = 'COMPLETADA'
         AND DATE_TRUNC('month', COALESCE(
            fecha_completada AT TIME ZONE 'America/Bogota',
            fecha_programada::timestamp
          ))
             = DATE_TRUNC('month', NOW() AT TIME ZONE 'America/Bogota'))::int AS completadas_mes,
    (SELECT COALESCE(SUM(f.hectareas), 0)::numeric(12,2)
       FROM labores l
       JOIN solicitudes s ON s.id_solicitud = l.id_solicitud
       JOIN fincas f ON f.id_finca = s.id_finca
      WHERE l.estado_labor = 'COMPLETADA') AS hectareas_trabajadas,
    (SELECT COUNT(DISTINCT le.id_empleado)
       FROM labor_empleado le
       JOIN labores l ON l.id_labor = le.id_labor
      WHERE l.estado_labor = 'EN PROCESO')::int AS empleados_en_campo
`;

const SQL_DISTRIBUCION_ESTADOS = `
  SELECT estado_labor AS estado, COUNT(*)::int AS total
    FROM labores
   GROUP BY estado_labor
`;

const SQL_SERVICIOS_TOP = `
  SELECT sv.nombre_servicio AS nombre, COUNT(s.id_solicitud)::int AS total
    FROM solicitudes s
    JOIN servicios sv ON sv.id_servicio = s.id_servicio
   GROUP BY sv.id_servicio, sv.nombre_servicio
   ORDER BY total DESC, sv.nombre_servicio ASC
   LIMIT 5
`;

const SQL_SOLICITUDES = `
  SELECT s.id_solicitud AS id,
         c.nombre_completo AS cliente,
         f.nombre_predio   AS predio,
         sv.nombre_servicio AS labor,
         TO_CHAR(s.fecha_esperada, 'YYYY-MM-DD') AS fecha_deseada
    FROM solicitudes s
    JOIN usuarios  c  ON c.id_usuario  = s.id_cliente
    JOIN fincas    f  ON f.id_finca    = s.id_finca
    JOIN servicios sv ON sv.id_servicio = s.id_servicio
   WHERE s.estado_solicitud = 'PENDIENTE'
   ORDER BY s.fecha_creacion DESC, s.id_solicitud DESC
   LIMIT 10
`;

const SQL_NOVEDADES_RECIENTES = `
  SELECT n.id_novedad AS id,
         n.id_labor AS labor_id,
         n.comentario,
         u.nombre_completo AS autor,
         f.nombre_predio AS predio,
         sv.nombre_servicio AS servicio,
         l.estado_labor AS estado_labor,
         TO_CHAR(n.fecha_registro AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD HH24:MI') AS registrada
    FROM labor_novedades n
    JOIN usuarios u ON u.id_usuario = n.id_empleado
    JOIN labores l ON l.id_labor = n.id_labor
    JOIN solicitudes s ON s.id_solicitud = l.id_solicitud
    JOIN fincas f ON f.id_finca = s.id_finca
    JOIN servicios sv ON sv.id_servicio = s.id_servicio
   ORDER BY n.id_novedad DESC
   LIMIT 8
`;

async function obtenerDatosConsolidados() {
  const [resumen, estados, serviciosTop, solicitudes, novedades] = await Promise.all([
    pool.query(SQL_RESUMEN),
    pool.query(SQL_DISTRIBUCION_ESTADOS),
    pool.query(SQL_SERVICIOS_TOP),
    pool.query(SQL_SOLICITUDES),
    pool.query(SQL_NOVEDADES_RECIENTES)
  ]);

  return {
    resumen: resumen.rows[0],
    estados: estados.rows,
    serviciosTop: serviciosTop.rows,
    solicitudes: solicitudes.rows,
    novedades: novedades.rows
  };
}

module.exports = { obtenerDatosConsolidados };
