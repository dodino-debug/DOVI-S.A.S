const Notificacion = require('../models/notificacion.model');
const { esId } = require('../utils/entrada');

function esEnlaceInternoSeguro(enlace) {
  return typeof enlace === 'string' && enlace.startsWith('/') && !enlace.startsWith('//');
}

async function lista(req, res, next) {
  try {
    const notificaciones = await Notificacion.listarPorUsuario(req.session.usuario.id);
    const rol = req.session.usuario.rol;

    if (rol === 'admin') {
      return res.render('pages/notificaciones/admin', { notificaciones });
    }
    if (rol === 'empleado') {
      return res.render('pages/notificaciones/empleado', { notificaciones });
    }
    return res.render('pages/notificaciones/cliente', { notificaciones });
  } catch (error) {
    next(error);
  }
}

async function marcarLeida(req, res, next) {
  try {
    if (!esId(req.params.id)) return next();
    const resultado = await Notificacion.marcarLeida(
      Number(req.params.id),
      req.session.usuario.id
    );
    if (!resultado) return next();

    if (req.body.ir === 'true' && esEnlaceInternoSeguro(resultado.enlace)) {
      return res.redirect(resultado.enlace);
    }
    res.redirect('/notificaciones');
  } catch (error) {
    next(error);
  }
}

async function marcarTodasLeidas(req, res, next) {
  try {
    await Notificacion.marcarTodasLeidas(req.session.usuario.id);
    res.redirigir('/notificaciones', 'ok', 'Todas las notificaciones fueron marcadas como leídas.');
  } catch (error) {
    next(error);
  }
}

module.exports = { lista, marcarLeida, marcarTodasLeidas };
