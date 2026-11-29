const Reporte = require('../models/reporte.model');

const PREFIJO_FORMULA = /^[\s]*[=+\-@\t\r]/;
const DELIMITADOR_CSV = ';';

function sanitizarCeldaCsv(valor) {
  if (valor === null || valor === undefined) return '';
  let texto = String(valor);

  // Prevención OWASP contra CSV / Formula Injection en Excel, Sheets y LibreOffice.
  if (PREFIJO_FORMULA.test(texto)) {
    texto = `'${texto}`;
  }

  texto = texto.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  if (/[";\n]/.test(texto)) {
    return `"${texto.replace(/"/g, '""')}"`;
  }
  return texto;
}

function generarCsvSeguro(registros) {
  const encabezados = [
    'ID Labor',
    'ID Solicitud',
    'Fecha Programada',
    'Hora',
    'Estado',
    'Cliente',
    'Predio',
    'Ubicacion',
    'Hectareas',
    'Servicio',
    'Cuadrilla',
    'Inicio en Campo',
    'Fin en Campo',
    'Observaciones',
    'Novedades Registradas'
  ];

  const lineas = [encabezados.map(sanitizarCeldaCsv).join(DELIMITADOR_CSV)];

  for (const r of registros) {
    const fila = [
      r.id,
      r.solicitud_id,
      r.fecha_programada,
      r.hora_programada,
      r.estado,
      r.cliente,
      r.predio,
      r.ubicacion,
      r.area_hectareas,
      r.servicio,
      r.cuadrilla || 'Sin asignar',
      r.iniciada || '',
      r.completada || '',
      r.observaciones || '',
      r.total_novedades
    ];
    lineas.push(fila.map(sanitizarCeldaCsv).join(DELIMITADOR_CSV));
  }

  // BOM UTF-8 para abrir acentos y eñes correctamente en Excel.
  return `\uFEFF${lineas.join('\r\n')}\r\n`;
}

async function obtenerDatosReporte(filtros) {
  const [catalogos, datos] = await Promise.all([
    Reporte.obtenerCatalogosFiltros(),
    Reporte.consultarOperativo(filtros)
  ]);

  return {
    catalogos,
    resumen: datos.resumen,
    registros: datos.registros
  };
}

module.exports = {
  sanitizarCeldaCsv,
  generarCsvSeguro,
  obtenerDatosReporte
};