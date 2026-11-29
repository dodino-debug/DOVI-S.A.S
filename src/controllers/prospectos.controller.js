const { validationResult } = require('express-validator');
const Prospecto = require('../models/prospecto.model');
const {
  ETIQUETA_ESTADO_PROSPECTO,
  normalizarTelefonoParaCliente
} = require('../services/prospectos.service');
const { ESTADOS_PROSPECTO } = require('../validators/prospecto.validator');
const { esId, texto } = require('../utils/entrada');

const FILTROS_VALIDOS = ['TODOS', ...ESTADOS_PROSPECTO];

function construirUrlCrearCliente(p) {
  const params = new URLSearchParams({
    nombre: p.nombre_completo,
    correo: p.correo,
    telefono: normalizarTelefonoParaCliente(p.telefono)
  });
  return `/admin/clientes/nuevo?${params.toString()}`;
}

async function lista(req, res, next) {
  try {
    const param = texto(req.query.estado).toUpperCase();
    const filtroEstado = param && FILTROS_VALIDOS.includes(param) ? param : 'TODOS';

    const [prospectos, resumen] = await Promise.all([
      Prospecto.listar({ estado: filtroEstado }),
      Prospecto.contarPorEstado()
    ]);

    res.render('pages/admin/prospectos/lista', {
      prospectos: prospectos.map((p) => ({
        ...p,
        urlCrearCuenta: construirUrlCrearCliente(p)
      })),
      resumen,
      filtroEstado,
      estadosProspecto: ESTADOS_PROSPECTO,
      etiquetaEstado: ETIQUETA_ESTADO_PROSPECTO
    });
  } catch (error) {
    next(error);
  }
}

async function cambiarEstado(req, res, next) {
  try {
    if (!esId(req.params.id)) return next();
    if (!validationResult(req).isEmpty()) {
      const error = new Error('El estado indicado para el prospecto no es válido.');
      error.status = 400;
      error.exponer = true;
      return next(error);
    }

    const estado = texto(req.body.estado).toUpperCase();
    const actualizado = await Prospecto.actualizarEstado(Number(req.params.id), estado);
    if (!actualizado) return next();

    res.redirigir(
      '/admin/prospectos',
      'ok',
      `Estado de "${actualizado.nombre_completo}" actualizado a ${ETIQUETA_ESTADO_PROSPECTO[estado] || estado}.`
    );
  } catch (error) {
    next(error);
  }
}

module.exports = { lista, cambiarEstado };
