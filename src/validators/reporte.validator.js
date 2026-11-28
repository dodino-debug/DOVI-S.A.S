const { query } = require('express-validator');

const ESTADOS_REPORTE = ['PENDIENTE', 'EN PROCESO', 'COMPLETADA', 'CANCELADA'];

const validarFiltrosReporte = [
  query('desde', 'La fecha inicial debe tener formato válido (AAAA-MM-DD).')
    .optional({ values: 'falsy' })
    .isString()
    .bail()
    .matches(/^\d{4}-\d{2}-\d{2}$/)
    .bail()
    .isISO8601({ strict: true }),
  query('hasta', 'La fecha final debe tener formato válido (AAAA-MM-DD) y ser mayor o igual a la inicial.')
    .optional({ values: 'falsy' })
    .isString()
    .bail()
    .matches(/^\d{4}-\d{2}-\d{2}$/)
    .bail()
    .isISO8601({ strict: true })
    .bail()
    .custom((hasta, { req }) => {
      const desde = typeof req.query.desde === 'string' ? req.query.desde.trim() : '';
      if (desde && /^\d{4}-\d{2}-\d{2}$/.test(desde)) {
        return hasta >= desde;
      }
      return true;
    }),
  query('estado', 'El estado seleccionado no es válido.')
    .optional({ values: 'falsy' })
    .isIn(ESTADOS_REPORTE),
  query('cliente', 'El cliente seleccionado no es válido.')
    .optional({ values: 'falsy' })
    .isInt({ min: 1, max: 2147483647 }),
  query('finca', 'La finca seleccionada no es válida.')
    .optional({ values: 'falsy' })
    .isInt({ min: 1, max: 2147483647 }),
  query('empleado', 'El empleado seleccionado no es válido.')
    .optional({ values: 'falsy' })
    .isInt({ min: 1, max: 2147483647 })
];

module.exports = { validarFiltrosReporte, ESTADOS_REPORTE };
