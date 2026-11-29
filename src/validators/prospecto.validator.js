const { body } = require('express-validator');

const ESTADOS_PROSPECTO = ['NUEVO', 'CONTACTADO', 'CONVERTIDO', 'DESCARTADO'];

const validarProspectoPublico = [
  body('nombre_completo', 'Ingresa tu nombre completo (entre 3 y 120 caracteres).')
    .isString()
    .bail()
    .trim()
    .isLength({ min: 3, max: 120 }),
  body('empresa_o_finca', 'El nombre de la finca o empresa no puede superar los 120 caracteres.')
    .optional({ values: 'falsy' })
    .isString()
    .bail()
    .trim()
    .isLength({ max: 120 }),
  body('telefono', 'Ingresa un número de teléfono o WhatsApp válido (7 a 30 caracteres).')
    .isString()
    .bail()
    .trim()
    .matches(/^\+?[0-9\s\-()]{7,30}$/)
    .custom((valor) => {
      const digitos = valor.replace(/\D/g, '');
      return digitos.length >= 7 && digitos.length <= 15;
    }),
  body('correo', 'Ingresa un correo electrónico válido (máximo 150 caracteres).')
    .isString()
    .bail()
    .trim()
    .toLowerCase()
    .isEmail()
    .isLength({ max: 150 }),
  body('municipio', 'El municipio no puede superar los 100 caracteres.')
    .optional({ values: 'falsy' })
    .isString()
    .bail()
    .trim()
    .isLength({ max: 100 }),
  body('servicio_interes', 'El servicio de interés no puede superar los 120 caracteres.')
    .optional({ values: 'falsy' })
    .isString()
    .bail()
    .trim()
    .isLength({ max: 120 }),
  body('mensaje', 'El mensaje no puede superar los 1000 caracteres.')
    .optional({ values: 'falsy' })
    .isString()
    .bail()
    .trim()
    .isLength({ max: 1000 })
];

const validarEstadoProspecto = [
  body('estado', 'Selecciona un estado válido para el prospecto.').isIn(ESTADOS_PROSPECTO)
];

module.exports = {
  ESTADOS_PROSPECTO,
  validarProspectoPublico,
  validarEstadoProspecto
};
