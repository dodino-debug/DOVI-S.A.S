const router = require('express').Router();
const { requerirRol } = require('../middlewares/auth');
const { evitarCache } = require('../middlewares/cache');
const setAdminMenu = require('../middlewares/adminMenu');
const notificaciones = require('../controllers/notificaciones.controller');

const cualquierRolActivo = requerirRol('admin', 'empleado', 'cliente');

router.use('/notificaciones', cualquierRolActivo, evitarCache, (req, res, next) => {
  if (req.session.usuario && req.session.usuario.rol === 'admin') {
    return setAdminMenu(req, res, next);
  }
  next();
});

router.get('/notificaciones', notificaciones.lista);
router.post('/notificaciones/leer-todas', notificaciones.marcarTodasLeidas);
router.post('/notificaciones/:id/leer', notificaciones.marcarLeida);

module.exports = router;
