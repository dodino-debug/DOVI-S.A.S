const { validationResult } = require('express-validator');
const Servicio = require('../models/servicio.model');
const prospectosService = require('../services/prospectos.service');
const { rutaInicial } = require('../config/roles');
const { texto, mensajesDeError } = require('../utils/entrada');

const MENSAJE_EXITO_PROSPECTO =
  '¡Gracias por contactarnos! Recibimos tus datos y el equipo de DOVI S.A.S. se comunicará contigo pronto.';

const PERFILES_EDITORIALES = [
  {
    patron: /cosecha|palma/i,
    etiqueta: 'PRODUCCIÓN EN CAMPO',
    imagen: '/img/servicio-cosecha.avif',
    resumen: 'Cuadrillas especializadas para recolección oportuna y cuidado integral del racimo.'
  },
  {
    patron: /siembra|plantaci/i,
    etiqueta: 'ESTABLECIMIENTO',
    imagen: '/img/servicio-siembra.avif',
    resumen: 'Preparación, trazado y establecimiento técnico de cultivos con personal capacitado.'
  },
  {
    patron: /mantenimiento|poda|limpia|plateo/i,
    etiqueta: 'CUIDADO CONTINUO',
    imagen: '/img/servicio-mantenimiento.avif',
    resumen: 'Labores programadas de limpieza, poda y conservación para maximizar el rendimiento.'
  },
  {
    patron: /asistencia|t[eé]cnica|asesor/i,
    etiqueta: 'ACOMPAÑAMIENTO',
    imagen: '/img/servicio-asistencia.avif',
    resumen: 'Seguimiento agronómico, diagnóstico en terreno y recomendaciones oportunas.'
  }
];

const IMAGENES_FALLBACK = [
  '/img/servicio-cosecha.avif',
  '/img/servicio-siembra.avif',
  '/img/servicio-mantenimiento.avif',
  '/img/servicio-asistencia.avif'
];

function enriquecerServicioEditorial(servicio, indice) {
  const textoClave = `${servicio.nombre} ${servicio.descripcion || ''}`;
  const perfil = PERFILES_EDITORIALES.find((p) => p.patron.test(textoClave));

  return {
    id: servicio.id,
    nombre: servicio.nombre,
    etiqueta: perfil ? perfil.etiqueta : 'SERVICIO AGRÍCOLA',
    imagen: perfil ? perfil.imagen : IMAGENES_FALLBACK[indice % IMAGENES_FALLBACK.length],
    descripcion:
      servicio.descripcion &&
      servicio.descripcion.trim().toLowerCase() !== servicio.nombre.trim().toLowerCase()
        ? servicio.descripcion
        : perfil
          ? perfil.resumen
          : 'Servicio agrícola ejecutado por personal calificado de DOVI S.A.S.'
  };
}

function datosComunesPublicos(req) {
  const usuario = req.session && req.session.usuario;
  return {
    rutaPanel: usuario ? rutaInicial(usuario) : null,
    contacto: prospectosService.obtenerContactoPublico()
  };
}

async function mostrarInicio(req, res, next) {
  try {
    const serviciosActivos = await Servicio.listarActivos();
    res.render('pages/public/inicio', {
      ...datosComunesPublicos(req),
      servicios: serviciosActivos.map(enriquecerServicioEditorial)
    });
  } catch (error) {
    next(error);
  }
}

function mostrarComoFunciona(req, res) {
  res.render('pages/public/como-funciona', datosComunesPublicos(req));
}

async function renderizarQuieroSerCliente(req, res, estado = 200, formulario = {}, errores = []) {
  const serviciosActivos = await Servicio.listarActivos();
  const nombresServicios = serviciosActivos.map((s) => s.nombre);
  const servicioPreseleccionado = formulario.servicio_interes || '';

  res.status(estado).render('pages/public/quiero-ser-cliente', {
    ...datosComunesPublicos(req),
    servicios: serviciosActivos,
    servicioPersonalizado:
      servicioPreseleccionado &&
      servicioPreseleccionado !== 'Otro servicio agrícola' &&
      !nombresServicios.includes(servicioPreseleccionado)
        ? servicioPreseleccionado
        : '',
    formulario: {
      nombre_completo: formulario.nombre_completo || '',
      empresa_o_finca: formulario.empresa_o_finca || '',
      telefono: formulario.telefono || '',
      correo: formulario.correo || '',
      municipio: formulario.municipio || '',
      servicio_interes: servicioPreseleccionado,
      mensaje: formulario.mensaje || ''
    },
    errores
  });
}

async function mostrarQuieroSerCliente(req, res, next) {
  try {
    const servicio = texto(req.query.servicio).slice(0, 120);
    await renderizarQuieroSerCliente(req, res, 200, { servicio_interes: servicio }, []);
  } catch (error) {
    next(error);
  }
}

function interceptarHoneypot(req, res, next) {
  if (prospectosService.esHoneypotActivado(req.body)) {
    return res.redirigir('/quiero-ser-cliente', 'ok', MENSAJE_EXITO_PROSPECTO);
  }
  next();
}

async function registrarProspecto(req, res, next) {
  const formulario = {
    nombre_completo: texto(req.body.nombre_completo),
    empresa_o_finca: texto(req.body.empresa_o_finca),
    telefono: texto(req.body.telefono),
    correo: texto(req.body.correo).toLowerCase(),
    municipio: texto(req.body.municipio),
    servicio_interes: texto(req.body.servicio_interes),
    mensaje: texto(req.body.mensaje)
  };

  try {
    const resultado = validationResult(req);
    if (!resultado.isEmpty()) {
      return await renderizarQuieroSerCliente(req, res, 400, formulario, mensajesDeError(resultado));
    }

    await prospectosService.registrarProspectoPublico(req.body);
    res.redirigir('/quiero-ser-cliente', 'ok', MENSAJE_EXITO_PROSPECTO);
  } catch (error) {
    next(error);
  }
}

module.exports = {
  mostrarInicio,
  mostrarComoFunciona,
  mostrarQuieroSerCliente,
  interceptarHoneypot,
  registrarProspecto,
  enriquecerServicioEditorial,
  MENSAJE_EXITO_PROSPECTO
};
