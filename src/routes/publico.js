const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const publico = require('../controllers/publico.controller');
const { evitarCache } = require('../middlewares/cache');
const { validarProspectoPublico } = require('../validators/prospecto.validator');

const limitarProspectos = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: 'Has enviado demasiadas solicitudes en poco tiempo. Espera unos minutos e inténtalo de nuevo.'
});

router.get('/', evitarCache, publico.mostrarInicio);
router.get('/como-funciona', evitarCache, publico.mostrarComoFunciona);
router.get('/quiero-ser-cliente', evitarCache, publico.mostrarQuieroSerCliente);

router.post(
  '/prospectos',
  evitarCache,
  limitarProspectos,
  publico.interceptarHoneypot,
  validarProspectoPublico,
  publico.registrarProspecto
);

module.exports = router;
