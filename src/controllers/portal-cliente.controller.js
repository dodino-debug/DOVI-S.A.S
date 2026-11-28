const { validationResult } = require('express-validator');
const Finca = require('../models/finca.model');
const Servicio = require('../models/servicio.model');
const Solicitud = require('../models/solicitud.model');
const seguimientoService = require('../services/seguimiento.service');
const notificacionesService = require('../services/notificaciones.service');
const { ESTADO_SOLICITUD } = require('../config/estados');
const { fechaMinima } = require('../validators/solicitud.validator');
const { esId, texto, mensajesDeError } = require('../utils/entrada');

async function mostrarServicios(req, res, next) {
  try {
    const servicios = await Servicio.listarActivos();
    res.render('pages/cliente/servicios', { servicios });
  } catch (error) {
    next(error);
  }
}

async function mostrarSolicitudes(req, res, next) {
  try {
    const solicitudes = await Solicitud.listarPorCliente(req.session.usuario.id);
    res.render('pages/cliente/solicitudes', {
      solicitudes,
      estados: ESTADO_SOLICITUD,
      etiquetaLabor: seguimientoService.ETIQUETA_LABOR_CLIENTE
    });
  } catch (error) {
    next(error);
  }
}

async function verSeguimiento(req, res, next) {
  try {
    if (!esId(req.params.id)) return next();
    const datos = await seguimientoService.obtenerSeguimientoCliente(
      Number(req.params.id),
      req.session.usuario.id
    );
    if (!datos) return next();

    res.render('pages/cliente/seguimiento', {
      ...datos,
      estados: ESTADO_SOLICITUD
    });
  } catch (error) {
    next(error);
  }
}

async function datosSeguimiento(req, res, next) {
  try {
    if (!esId(req.params.id)) {
      return res.status(404).json({ error: 'Solicitud no encontrada' });
    }
    const datos = await seguimientoService.obtenerSeguimientoCliente(
      Number(req.params.id),
      req.session.usuario.id
    );
    if (!datos) {
      return res.status(404).json({ error: 'Solicitud no encontrada' });
    }

    res.json({
      solicitud: {
        id: datos.solicitud.id,
        estado: datos.solicitud.estado,
        estadoEtiqueta: ESTADO_SOLICITUD[datos.solicitud.estado] || datos.solicitud.estado,
        fechaDeseada: datos.solicitud.fecha_deseada,
        notaAdmin: datos.solicitud.nota_admin || null
      },
      laborActual: datos.laborActual
        ? {
            id: datos.laborActual.id,
            estado: datos.laborActual.estado,
            estadoEtiqueta:
              datos.etiquetaLabor[datos.laborActual.estado] || datos.laborActual.estado,
            fechaProgramada: datos.laborActual.fecha_programada,
            horaProgramada: datos.laborActual.hora_programada,
            iniciada: datos.laborActual.iniciada || null,
            completada: datos.laborActual.completada || null,
            cuadrilla: datos.laborActual.cuadrilla || '',
            totalEmpleados: datos.laborActual.total_empleados
          }
        : null,
      pasos: datos.pasos,
      novedades: datos.novedades
    });
  } catch (error) {
    next(error);
  }
}

async function mostrarHistorial(req, res, next) {
  try {
    const serviciosCompletados = await Solicitud.listarHistorialCompletadoPorCliente(
      req.session.usuario.id
    );
    res.render('pages/cliente/historial', { serviciosCompletados });
  } catch (error) {
    next(error);
  }
}

async function renderizarFormulario(req, res, estado = 200, formulario = {}, errores = []) {
  const [fincas, servicios] = await Promise.all([
    Finca.listarPorCliente(req.session.usuario.id),
    Servicio.listarActivos()
  ]);
  res.status(estado).render('pages/cliente/solicitar', {
    predios: fincas.filter((finca) => finca.activo),
    servicios,
    fechaMinima: fechaMinima(),
    formulario,
    errores
  });
}

async function mostrarFormulario(req, res, next) {
  try {
    await renderizarFormulario(req, res, 200, { servicio: texto(req.query.servicio) });
  } catch (error) {
    next(error);
  }
}

async function crearSolicitud(req, res, next) {
  const formulario = {
    predio: texto(req.body.predio),
    servicio: texto(req.body.servicio),
    fecha: texto(req.body.fecha),
    detalles: texto(req.body.detalles)
  };

  try {
    const resultado = validationResult(req);
    if (!resultado.isEmpty()) {
      return await renderizarFormulario(req, res, 400, formulario, mensajesDeError(resultado));
    }

    const solicitudId = await Solicitud.crearPendiente(req.session.usuario.id, {
      predio: Number(formulario.predio),
      servicio: Number(formulario.servicio),
      fecha: formulario.fecha,
      detalles: formulario.detalles
    });
    if (!solicitudId) {
      return await renderizarFormulario(req, res, 400, formulario, [
        'Verifica que el predio esté activo y sea tuyo, que el servicio siga disponible y que la fecha sea válida.'
      ]);
    }

    await notificacionesService.notificarNuevaSolicitud(solicitudId);

    res.redirigir(`/cliente/solicitudes/${solicitudId}`, 'ok', 'Solicitud enviada para revisión.');
  } catch (error) {
    next(error);
  }
}

module.exports = {
  mostrarServicios,
  mostrarSolicitudes,
  verSeguimiento,
  datosSeguimiento,
  mostrarHistorial,
  mostrarFormulario,
  crearSolicitud
};
