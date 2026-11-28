const router = require('express').Router();
const { requerirRol } = require('../middlewares/auth');
const { evitarCache } = require('../middlewares/cache');
const empleado = require('../controllers/empleado.controller');
const { validarNovedadCampo, validarFinalizarLabor } = require('../validators/labor.validator');

router.use('/empleado', requerirRol('empleado'), evitarCache);

router.get('/empleado', (req, res) => res.redirect('/empleado/labores'));
router.get('/empleado/labores', empleado.lista);
router.get('/empleado/labores/:id', empleado.detalle);
router.post('/empleado/labores/:id/iniciar', empleado.iniciar);
router.post('/empleado/labores/:id/novedades', validarNovedadCampo, empleado.registrarNovedad);
router.post('/empleado/labores/:id/finalizar', validarFinalizarLabor, empleado.finalizar);

module.exports = router;
