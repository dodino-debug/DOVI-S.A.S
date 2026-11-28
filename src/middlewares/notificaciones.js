const Notificacion = require('../models/notificacion.model');

module.exports = async function cargarContadorNotificaciones(req, res, next) {
  res.locals.notificacionesNoLeidas = 0;

  if (req.path.startsWith('/api/')) return next();
  const usuario = req.session && req.session.usuario;
  if (!usuario) return next();

  try {
    res.locals.notificacionesNoLeidas = await Notificacion.contarNoLeidas(usuario.id);
  } catch (error) {
    console.error('[NOTIFICACION][CONTADOR]', error.message);
  }
  next();
};
