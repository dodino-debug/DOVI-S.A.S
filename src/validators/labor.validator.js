const { body } = require('express-validator');
const { fechaMinima } = require('./solicitud.validator');

function normalizarListaEmpleados(valor) {
  if (Array.isArray(valor)) return valor;
  if (typeof valor === 'string' && valor.trim() !== '') return [valor];
  return [];
}

const validarFechaProgramada = body('fecha', 'Selecciona una fecha programada válida que no haya pasado.')
  .isString()
  .bail()
  .matches(/^\d{4}-\d{2}-\d{2}$/)
  .bail()
  .isISO8601({ strict: true })
  .bail()
  .custom((fecha) => fecha >= fechaMinima());

const validarHoraProgramada = body('hora', 'Ingresa una hora válida en formato HH:MM.')
  .isString()
  .bail()
  .trim()
  .matches(/^([01]\d|2[0-3]):[0-5]\d$/);

const validarObservaciones = body('observaciones', 'Las observaciones no pueden superar los 255 caracteres.')
  .optional({ values: 'falsy' })
  .isString()
  .bail()
  .trim()
  .isLength({ max: 255 });

const validarEmpleados = body('empleados', 'Selecciona al menos un empleado activo válido para la cuadrilla.')
  .customSanitizer(normalizarListaEmpleados)
  .custom((lista) => {
    if (!Array.isArray(lista) || lista.length === 0) return false;
    return lista.every((id) => /^\d{1,9}$/.test(String(id)) && Number(id) >= 1 && Number(id) <= 2147483647);
  });

const validarProgramarLabor = [
  body('solicitud', 'Selecciona una solicitud válida.')
    .isString()
    .bail()
    .isInt({ min: 1, max: 2147483647 }),
  validarFechaProgramada,
  validarHoraProgramada,
  validarObservaciones,
  validarEmpleados
];

const validarEditarLabor = [
  validarFechaProgramada,
  validarHoraProgramada,
  validarObservaciones
];

const validarAsignarCuadrilla = [validarEmpleados];

const validarCancelarLabor = [
  body('motivo', 'Ingresa un motivo de cancelación de 3 a 255 caracteres.')
    .isString()
    .bail()
    .trim()
    .isLength({ min: 3, max: 255 })
];

const validarNovedadCampo = [
  body('comentario', 'Ingresa una novedad de campo de 3 a 255 caracteres.')
    .isString()
    .bail()
    .trim()
    .isLength({ min: 3, max: 255 })
];

const validarFinalizarLabor = [
  body('comentario', 'La nota de cierre no puede superar los 255 caracteres.')
    .optional({ values: 'falsy' })
    .isString()
    .bail()
    .trim()
    .isLength({ max: 255 })
];

module.exports = {
  validarProgramarLabor,
  validarEditarLabor,
  validarAsignarCuadrilla,
  validarCancelarLabor,
  validarNovedadCampo,
  validarFinalizarLabor,
  normalizarListaEmpleados
};
