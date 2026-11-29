const { validationResult } = require('express-validator');
const Labor = require('../models/labor.model');
const laboresService = require('../services/labores.service');
const notificacionesService = require('../services/notificaciones.service');
const { esId, texto, mensajesDeError } = require('../utils/entrada');

const ETIQUETA_ESTADO = {
  PENDIENTE: 'Pendiente',
  'EN PROCESO': 'En proceso',
  COMPLETADA: 'Finalizada',
  CANCELADA: 'Cancelada'
};

function normalizarFiltro(valor) {
  const limpio = texto(valor).toUpperCase();
  if (limpio === 'FINALIZADA' || limpio === 'COMPLETADA') return 'COMPLETADA';
  if (limpio === 'TODOS') return 'TODOS';
  return 'ACTIVAS';
}

async function renderizarDetalle(res, labor, estadoHttp = 200, errores = [], formularios = {}) {
  const [cuadrilla, novedades] = await Promise.all([
    Labor.listarCuadrilla(labor.id),
    Labor.listarNovedades(labor.id)
  ]);

  res.status(estadoHttp).render('pages/empleado/detalle', {
    labor,
    cuadrilla,
    novedades,
    errores,
    etiquetaEstado: ETIQUETA_ESTADO,
    formNovedad: formularios.novedad || '',
    formCierre: formularios.cierre || ''
  });
}

async function lista(req, res, next) {
  try {
    const empleadoId = req.session.usuario.id;
    const filtroEstado = normalizarFiltro(req.query.estado);

    const consultas = [Labor.listarPorEmpleado(empleadoId, { estado: filtroEstado })];
    if (req.session.usuario.esSupervisor) {
      consultas.push(Labor.listarPorEquipoSupervisor(empleadoId));
    }

    const [labores, laboresEquipo = []] = await Promise.all(consultas);

    res.render('pages/empleado/labores', {
      labores,
      laboresEquipo,
      filtroEstado,
      etiquetaEstado: ETIQUETA_ESTADO
    });
  } catch (error) {
    next(error);
  }
}

async function detalle(req, res, next) {
  try {
    if (!esId(req.params.id)) return next();
    const labor = await Labor.buscarPorIdYEmpleado(Number(req.params.id), req.session.usuario.id);
    if (!labor) return next();
    await renderizarDetalle(res, labor);
  } catch (error) {
    next(error);
  }
}

async function iniciar(req, res, next) {
  try {
    if (!esId(req.params.id)) return next();
    const laborId = Number(req.params.id);
    const empleadoId = req.session.usuario.id;

    try {
      const iniciada = await laboresService.iniciarLaborEmpleado({ laborId, empleadoId });
      if (!iniciada) return next();
    } catch (error) {
      if (error.negocio) {
        const labor = await Labor.buscarPorIdYEmpleado(laborId, empleadoId);
        if (!labor) return next();
        return await renderizarDetalle(res, labor, error.status || 409, [error.message]);
      }
      throw error;
    }

    await notificacionesService.notificarLaborIniciada(laborId);

    res.redirigir(
      `/empleado/labores/${laborId}`,
      'ok',
      'Labor iniciada. Ya puedes registrar novedades de campo.'
    );
  } catch (error) {
    next(error);
  }
}

async function registrarNovedad(req, res, next) {
  try {
    if (!esId(req.params.id)) return next();
    const laborId = Number(req.params.id);
    const empleadoId = req.session.usuario.id;

    // Verifica pertenencia antes de validar para prevenir IDOR.
    const labor = await Labor.buscarPorIdYEmpleado(laborId, empleadoId);
    if (!labor) return next();

    const comentario = texto(req.body.comentario);
    const resultado = validationResult(req);
    if (!resultado.isEmpty()) {
      return await renderizarDetalle(res, labor, 400, mensajesDeError(resultado), {
        novedad: comentario
      });
    }

    try {
      const registrada = await laboresService.registrarNovedadEmpleado({
        laborId,
        empleadoId,
        comentario
      });
      if (!registrada) return next();
    } catch (error) {
      if (error.negocio) {
        return await renderizarDetalle(res, labor, error.status || 409, [error.message], {
          novedad: comentario
        });
      }
      throw error;
    }

    await notificacionesService.notificarNovedadCampo({
      laborId,
      empleadoNombre: req.session.usuario.nombre,
      comentario
    });

    res.redirigir(`/empleado/labores/${laborId}`, 'ok', 'Novedad de campo registrada.');
  } catch (error) {
    next(error);
  }
}

async function finalizar(req, res, next) {
  try {
    if (!esId(req.params.id)) return next();
    const laborId = Number(req.params.id);
    const empleadoId = req.session.usuario.id;

    const labor = await Labor.buscarPorIdYEmpleado(laborId, empleadoId);
    if (!labor) return next();

    const comentario = texto(req.body.comentario);
    const resultado = validationResult(req);
    if (!resultado.isEmpty()) {
      return await renderizarDetalle(res, labor, 400, mensajesDeError(resultado), {
        cierre: comentario
      });
    }

    try {
      const finalizada = await laboresService.finalizarLaborEmpleado({
        laborId,
        empleadoId,
        comentario
      });
      if (!finalizada) return next();
    } catch (error) {
      if (error.negocio) {
        return await renderizarDetalle(res, labor, error.status || 409, [error.message], {
          cierre: comentario
        });
      }
      throw error;
    }

    await notificacionesService.notificarLaborFinalizada(laborId);

    res.redirigir(`/empleado/labores/${laborId}`, 'ok', 'Labor finalizada correctamente.');
  } catch (error) {
    next(error);
  }
}

module.exports = {
  lista,
  detalle,
  iniciar,
  registrarNovedad,
  finalizar,
  normalizarFiltro
};
