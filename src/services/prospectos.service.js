const Prospecto = require('../models/prospecto.model');
const notificacionesService = require('./notificaciones.service');
const { texto } = require('../utils/entrada');

const ETIQUETA_ESTADO_PROSPECTO = {
  NUEVO: 'Nuevo',
  CONTACTADO: 'Contactado',
  CONVERTIDO: 'Convertido',
  DESCARTADO: 'Descartado'
};

function esHoneypotActivado(body) {
  if (!body || typeof body !== 'object') return false;
  return typeof body.sitio_web === 'string' && body.sitio_web.trim().length > 0;
}

async function registrarProspectoPublico(body) {
  if (esHoneypotActivado(body)) {
    return { guardado: false, honeypot: true, id: null };
  }

  const datos = {
    nombreCompleto: texto(body.nombre_completo),
    empresaOFinca: texto(body.empresa_o_finca),
    telefono: texto(body.telefono),
    correo: texto(body.correo).toLowerCase(),
    municipio: texto(body.municipio),
    servicioInteres: texto(body.servicio_interes),
    mensaje: texto(body.mensaje)
  };

  const id = await Prospecto.crear(datos);
  await notificacionesService.notificarNuevoProspecto(id);

  return { guardado: true, honeypot: false, id };
}

function obtenerContactoPublico() {
  const telefonoRaw = (process.env.ADMIN_TELEFONO || '').trim();
  const correo = (process.env.ADMIN_EMAIL || '').trim() || null;
  const soloDigitos = telefonoRaw.replace(/\D/g, '');

  let numeroInternacional = null;
  if (soloDigitos.length === 10) {
    numeroInternacional = `57${soloDigitos}`;
  } else if (soloDigitos.length >= 7) {
    numeroInternacional = soloDigitos;
  }

  const mensajeWa = encodeURIComponent(
    'Hola DOVI S.A.S., estoy interesado en sus servicios agrícolas y quiero más información.'
  );
  const asuntoMail = encodeURIComponent(
    'Solicitud de información - Servicios Agrícolas DOVI S.A.S.'
  );

  return {
    telefono: soloDigitos ? telefonoRaw : null,
    whatsappUrl: numeroInternacional
      ? `https://wa.me/${numeroInternacional}?text=${mensajeWa}`
      : null,
    telUrl: numeroInternacional ? `tel:+${numeroInternacional}` : null,
    correo,
    mailtoUrl: correo ? `mailto:${correo}?subject=${asuntoMail}` : null
  };
}

function normalizarTelefonoParaCliente(telefono) {
  const limpio = String(telefono || '').trim();
  const prefijo = limpio.startsWith('+') ? '+' : '';
  const digitos = limpio.replace(/\D/g, '').slice(0, 19);
  return `${prefijo}${digitos}`;
}

module.exports = {
  ETIQUETA_ESTADO_PROSPECTO,
  esHoneypotActivado,
  registrarProspectoPublico,
  obtenerContactoPublico,
  normalizarTelefonoParaCliente
};
