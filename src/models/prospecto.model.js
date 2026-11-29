const pool = require('../config/db');

async function crear({
  nombreCompleto,
  empresaOFinca,
  telefono,
  correo,
  municipio,
  servicioInteres,
  mensaje
}) {
  const { rows } = await pool.query(
    `INSERT INTO prospectos (
       nombre_completo, empresa_o_finca, telefono, correo,
       municipio, servicio_interes, mensaje
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id`,
    [
      nombreCompleto,
      empresaOFinca || null,
      telefono,
      correo,
      municipio || null,
      servicioInteres || null,
      mensaje || null
    ]
  );
  return rows[0].id;
}

async function listar({ estado }) {
  const { rows } = await pool.query(
    `SELECT id,
            nombre_completo,
            COALESCE(empresa_o_finca, '') AS empresa_o_finca,
            telefono,
            correo,
            COALESCE(municipio, '') AS municipio,
            COALESCE(servicio_interes, '') AS servicio_interes,
            COALESCE(mensaje, '') AS mensaje,
            estado,
            TO_CHAR(creado_en AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD HH24:MI') AS creado
       FROM prospectos
      WHERE ($1::text IS NULL OR $1::text = 'TODOS' OR estado = $1::text)
      ORDER BY CASE estado
                 WHEN 'NUEVO' THEN 1
                 WHEN 'CONTACTADO' THEN 2
                 WHEN 'CONVERTIDO' THEN 3
                 ELSE 4
               END,
               creado_en DESC,
               id DESC`,
    [estado || null]
  );
  return rows;
}

async function contarPorEstado() {
  const { rows } = await pool.query(
    `SELECT COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE estado = 'NUEVO')::int AS nuevos,
            COUNT(*) FILTER (WHERE estado = 'CONTACTADO')::int AS contactados,
            COUNT(*) FILTER (WHERE estado = 'CONVERTIDO')::int AS convertidos,
            COUNT(*) FILTER (WHERE estado = 'DESCARTADO')::int AS descartados
       FROM prospectos`
  );
  return rows[0];
}

async function buscarPorId(id) {
  const { rows } = await pool.query(
    `SELECT id,
            nombre_completo,
            COALESCE(empresa_o_finca, '') AS empresa_o_finca,
            telefono,
            correo,
            COALESCE(municipio, '') AS municipio,
            COALESCE(servicio_interes, '') AS servicio_interes,
            COALESCE(mensaje, '') AS mensaje,
            estado,
            TO_CHAR(creado_en AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD HH24:MI') AS creado
       FROM prospectos
      WHERE id = $1`,
    [id]
  );
  return rows[0] || null;
}

async function actualizarEstado(id, estado) {
  const { rows } = await pool.query(
    `UPDATE prospectos
        SET estado = $2
      WHERE id = $1
      RETURNING id, nombre_completo, estado`,
    [id, estado]
  );
  return rows[0] || null;
}

module.exports = {
  crear,
  listar,
  contarPorEstado,
  buscarPorId,
  actualizarEstado
};
