const { validationResult } = require('express-validator');
const reportesService = require('../services/reportes.service');
const pdfService = require('../services/pdf.service');
const { ESTADO_LABOR } = require('../config/estados');
const { ESTADOS_REPORTE } = require('../validators/reporte.validator');
const { fechaMinima } = require('../validators/solicitud.validator');
const { texto, mensajesDeError } = require('../utils/entrada');

function leerFiltros(query) {
  const desde = texto(query.desde);
  const hasta = texto(query.hasta);
  const estado = texto(query.estado);
  const cliente = texto(query.cliente);
  const finca = texto(query.finca);
  const empleado = texto(query.empleado);

  return {
    brutos: { desde, hasta, estado, cliente, finca, empleado },
    consulta: {
      fechaDesde: desde || null,
      fechaHasta: hasta || null,
      estado: estado || null,
      clienteId: cliente ? Number(cliente) : null,
      fincaId: finca ? Number(finca) : null,
      empleadoId: empleado ? Number(empleado) : null
    }
  };
}

function construirUrlExportacion(rutaBase, brutos) {
  const params = new URLSearchParams();
  Object.entries(brutos).forEach(([clave, valor]) => {
    if (valor) params.set(clave, valor);
  });
  const cadena = params.toString();
  return cadena ? `${rutaBase}?${cadena}` : rutaBase;
}

async function mostrar(req, res, next) {
  try {
    const { brutos, consulta } = leerFiltros(req.query);
    const resultado = validationResult(req);

    if (!resultado.isEmpty()) {
      const { catalogos } = await reportesService.obtenerDatosReporte({});
      return res.status(400).render('pages/admin/reportes/index', {
        catalogos,
        resumen: {
          total: 0,
          pendientes: 0,
          en_proceso: 0,
          completadas: 0,
          canceladas: 0,
          hectareas_completadas: 0
        },
        registros: [],
        filtros: brutos,
        errores: mensajesDeError(resultado),
        estadosReporte: ESTADOS_REPORTE,
        estadoLabor: ESTADO_LABOR,
        urlCsv: null,
        urlPdf: null
      });
    }

    const { catalogos, resumen, registros } = await reportesService.obtenerDatosReporte(consulta);

    res.render('pages/admin/reportes/index', {
      catalogos,
      resumen,
      registros,
      filtros: brutos,
      errores: [],
      estadosReporte: ESTADOS_REPORTE,
      estadoLabor: ESTADO_LABOR,
      urlCsv: construirUrlExportacion('/admin/reportes/csv', brutos),
      urlPdf: construirUrlExportacion('/admin/reportes/pdf', brutos)
    });
  } catch (error) {
    next(error);
  }
}

async function exportarCsv(req, res, next) {
  try {
    const resultado = validationResult(req);
    if (!resultado.isEmpty()) {
      const error = new Error(mensajesDeError(resultado)[0]);
      error.status = 400;
      error.exponer = true;
      return next(error);
    }

    const { consulta } = leerFiltros(req.query);
    const { registros } = await reportesService.obtenerDatosReporte(consulta);
    const csv = reportesService.generarCsvSeguro(registros);
    const fecha = fechaMinima();

    res.set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="dovi-reporte-labores-${fecha}.csv"`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store'
    });
    res.send(csv);
  } catch (error) {
    next(error);
  }
}

async function exportarPdf(req, res, next) {
  try {
    const resultado = validationResult(req);
    if (!resultado.isEmpty()) {
      const error = new Error(mensajesDeError(resultado)[0]);
      error.status = 400;
      error.exponer = true;
      return next(error);
    }

    const { brutos, consulta } = leerFiltros(req.query);
    const { catalogos, resumen, registros } = await reportesService.obtenerDatosReporte(consulta);
    const pdfBuffer = await pdfService.generarReportePdf({
      resumen,
      registros,
      filtros: brutos,
      catalogos
    });
    const fecha = fechaMinima();

    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="dovi-reporte-labores-${fecha}.pdf"`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store'
    });
    res.send(pdfBuffer);
  } catch (error) {
    next(error);
  }
}

module.exports = { mostrar, exportarCsv, exportarPdf };
