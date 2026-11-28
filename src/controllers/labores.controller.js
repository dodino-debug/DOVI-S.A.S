const { validationResult } = require('express-validator');
const Labor = require('../models/labor.model');
const laboresService = require('../services/labores.service');
const notificacionesService = require('../services/notificaciones.service');
const { ESTADO_LABOR, ESTADO_SOLICITUD } = require('../config/estados');
const { fechaMinima } = require('../validators/solicitud.validator');
const { normalizarListaEmpleados } = require('../validators/labor.validator');
const { esId, texto, mensajesDeError } = require('../utils/entrada');

const ESTADOS_FILTRO = ['PENDIENTE', 'EN PROCESO', 'COMPLETADA', 'CANCELADA'];
const FILTROS_VALIDOS = ['ACTIVAS', 'TODOS', ...ESTADOS_FILTRO];

async function renderizarNueva(res, estado = 200, formulario = {}, errores = []) {
  const [solicitudes, empleados] = await Promise.all([
    Labor.listarSolicitudesProgramables(),
    Labor.listarEmpleadosActivos()
  ]);

  res.status(estado).render('pages/admin/labores/nueva', {
    solicitudes,
    empleados,
    formulario: {
      solicitud: formulario.solicitud || '',
      fecha: formulario.fecha || '',
      hora: formulario.hora || '07:00',
      observaciones: formulario.observaciones || '',
      empleados: (formulario.empleados || []).map(Number)
    },
    errores,
    fechaMinima: fechaMinima(),
    estadoSolicitud: ESTADO_SOLICITUD
  });
}

async function renderizarDetalle(res, labor, estado = 200, errores = [], formularios = {}) {
  const [cuadrilla, empleadosActivos, novedades] = await Promise.all([
    Labor.listarCuadrilla(labor.id),
    Labor.listarEmpleadosActivos(),
    Labor.listarNovedades(labor.id)
  ]);

  const seleccionados = Array.isArray(formularios.empleados)
    ? formularios.empleados.map(Number)
    : cuadrilla.filter((e) => e.activo).map((e) => e.id);

  res.status(estado).render('pages/admin/labores/detalle', {
    labor,
    cuadrilla,
    empleadosActivos,
    novedades,
    seleccionados,
    errores,
    fechaMinima: fechaMinima(),
    estadoLabor: ESTADO_LABOR,
    estadoSolicitud: ESTADO_SOLICITUD,
    formProgramacion: {
      fecha: formularios.fecha !== undefined ? formularios.fecha : labor.fecha_programada,
      hora: formularios.hora !== undefined ? formularios.hora : labor.hora_programada,
      observaciones:
        formularios.observaciones !== undefined ? formularios.observaciones : labor.observaciones
    },
    formCancelacion: {
      motivo: formularios.motivo || ''
    }
  });
}

async function lista(req, res, next) {
  try {
    const estadoParam = typeof req.query.estado === 'string' ? req.query.estado.trim() : '';
    const estado = estadoParam && FILTROS_VALIDOS.includes(estadoParam) ? estadoParam : 'ACTIVAS';
    const [labores, solicitudesProgramables] = await Promise.all([
      Labor.listar({ estado }),
      Labor.listarSolicitudesProgramables()
    ]);

    res.render('pages/admin/labores/lista', {
      labores,
      solicitudesProgramables,
      filtroEstado: estado,
      estadosFiltro: ESTADOS_FILTRO,
      estadoLabor: ESTADO_LABOR,
      estadoSolicitud: ESTADO_SOLICITUD
    });
  } catch (error) {
    next(error);
  }
}

async function formularioNueva(req, res, next) {
  try {
    const solicitudId = esId(req.query.solicitud) ? String(req.query.solicitud) : '';
    const formulario = { solicitud: solicitudId, hora: '07:00', empleados: [] };

    if (solicitudId) {
      const programables = await Labor.listarSolicitudesProgramables();
      const encontrada = programables.find((s) => String(s.id) === solicitudId);
      if (encontrada) {
        const hoy = fechaMinima();
        formulario.fecha = encontrada.fecha_deseada >= hoy ? encontrada.fecha_deseada : hoy;
      }
    }

    await renderizarNueva(res, 200, formulario, []);
  } catch (error) {
    next(error);
  }
}

async function crear(req, res, next) {
  const empleados = normalizarListaEmpleados(req.body.empleados);
  const formulario = {
    solicitud: texto(req.body.solicitud),
    fecha: texto(req.body.fecha),
    hora: texto(req.body.hora),
    observaciones: texto(req.body.observaciones),
    empleados
  };

  try {
    const resultado = validationResult(req);
    if (!resultado.isEmpty()) {
      return await renderizarNueva(res, 400, formulario, mensajesDeError(resultado));
    }

    const laborId = await laboresService.programarLabor({
      solicitudId: Number(formulario.solicitud),
      adminId: req.session.usuario.id,
      fecha: formulario.fecha,
      hora: formulario.hora,
      observaciones: formulario.observaciones,
      empleados
    });

    await notificacionesService.notificarLaborProgramada(laborId);

    res.redirigir(`/admin/labores/${laborId}`, 'ok', 'Labor programada y cuadrilla asignada.');
  } catch (error) {
    if (error.negocio) {
      return renderizarNueva(res, error.status || 400, formulario, [error.message]).catch(next);
    }
    if (error.code === '23505') {
      return renderizarNueva(res, 409, formulario, [
        'Esta solicitud ya tiene una labor activa o completada.'
      ]).catch(next);
    }
    next(error);
  }
}

async function detalle(req, res, next) {
  try {
    if (!esId(req.params.id)) return next();
    const labor = await Labor.buscarPorId(Number(req.params.id));
    if (!labor) return next();
    await renderizarDetalle(res, labor);
  } catch (error) {
    next(error);
  }
}

async function actualizarProgramacion(req, res, next) {
  try {
    if (!esId(req.params.id)) return next();
    const laborId = Number(req.params.id);
    const labor = await Labor.buscarPorId(laborId);
    if (!labor) return next();

    const datos = {
      fecha: texto(req.body.fecha),
      hora: texto(req.body.hora),
      observaciones: texto(req.body.observaciones)
    };

    const resultado = validationResult(req);
    if (!resultado.isEmpty()) {
      return await renderizarDetalle(res, labor, 400, mensajesDeError(resultado), datos);
    }

    try {
      const actualizada = await laboresService.actualizarProgramacion({ laborId, ...datos });
      if (!actualizada) return next();
    } catch (error) {
      if (error.negocio) {
        return await renderizarDetalle(res, labor, error.status || 400, [error.message], datos);
      }
      throw error;
    }

    res.redirigir(`/admin/labores/${laborId}`, 'ok', 'Programación de la labor actualizada.');
  } catch (error) {
    next(error);
  }
}

async function actualizarCuadrilla(req, res, next) {
  try {
    if (!esId(req.params.id)) return next();
    const laborId = Number(req.params.id);
    const labor = await Labor.buscarPorId(laborId);
    if (!labor) return next();

    const empleados = normalizarListaEmpleados(req.body.empleados);
    const resultado = validationResult(req);
    if (!resultado.isEmpty()) {
      return await renderizarDetalle(res, labor, 400, mensajesDeError(resultado), { empleados });
    }

    try {
      const actualizada = await laboresService.actualizarCuadrilla({ laborId, empleados });
      if (!actualizada) return next();
    } catch (error) {
      if (error.negocio) {
        return await renderizarDetalle(res, labor, error.status || 400, [error.message], { empleados });
      }
      throw error;
    }

    await notificacionesService.notificarCuadrillaActualizada(laborId);

    res.redirigir(`/admin/labores/${laborId}`, 'ok', 'Cuadrilla actualizada correctamente.');
  } catch (error) {
    next(error);
  }
}

async function cancelar(req, res, next) {
  try {
    if (!esId(req.params.id)) return next();
    const laborId = Number(req.params.id);
    const labor = await Labor.buscarPorId(laborId);
    if (!labor) return next();

    const motivo = texto(req.body.motivo);
    const resultado = validationResult(req);
    if (!resultado.isEmpty()) {
      return await renderizarDetalle(res, labor, 400, mensajesDeError(resultado), { motivo });
    }

    try {
      const cancelada = await laboresService.cancelarLabor({ laborId, motivo });
      if (!cancelada) return next();
    } catch (error) {
      if (error.negocio) {
        return await renderizarDetalle(res, labor, error.status || 400, [error.message], { motivo });
      }
      throw error;
    }

    await notificacionesService.notificarLaborCancelada({ laborId, motivo });

    res.redirigir(`/admin/labores/${laborId}`, 'ok', 'Labor cancelada.');
  } catch (error) {
    next(error);
  }
}

module.exports = {
  lista,
  formularioNueva,
  crear,
  detalle,
  actualizarProgramacion,
  actualizarCuadrilla,
  cancelar
};
