const nodemailer = require('nodemailer');

const DOMINIOS_OMITIDOS = /\.(test|example|local)$/i;
const URL_PUBLICA_DEFECTO = 'https://dovi-s-a-s-1nsj.onrender.com';

function escaparHtml(valor) {
  return String(valor == null ? '' : valor)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function esDominioOmitido(correo) {
  if (typeof correo !== 'string') return false;
  const partes = correo.trim().toLowerCase().split('@');
  if (partes.length !== 2) return false;
  return DOMINIOS_OMITIDOS.test(partes[1]);
}

function obtenerUrlBase() {
  const valor = (process.env.APP_URL || '').trim() || URL_PUBLICA_DEFECTO;
  return valor.replace(/\/+$/, '');
}

function crearTransporter() {
  const user = (process.env.MAIL_USER || '').trim();
  const pass = (process.env.MAIL_PASS || '').trim();
  return nodemailer.createTransport({
    service: 'gmail',
    auth: { user, pass }
  });
}

function construirHtmlCorreo({ titulo, saludo, parrafos = [], detalles = [], ctaTexto = null, ctaUrl = null }) {
  const filasDetalles = detalles
    .filter((d) => d && d.valor)
    .map(
      (d) =>
        `<tr>
          <td style="padding:8px 12px;font-size:13px;font-weight:600;color:#4f5f55;border-bottom:1px solid #e5ece6;width:36%;">${escaparHtml(d.etiqueta)}</td>
          <td style="padding:8px 12px;font-size:14px;color:#1e2923;border-bottom:1px solid #e5ece6;">${escaparHtml(d.valor)}</td>
        </tr>`
    )
    .join('');

  const bloqueDetalles = filasDetalles
    ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:16px 0;border:1px solid #dce6de;border-radius:6px;border-collapse:collapse;background:#f8faf8;">${filasDetalles}</table>`
    : '';

  const bloqueParrafos = parrafos
    .filter(Boolean)
    .map((p) => `<p style="margin:0 0 12px;font-size:14px;line-height:1.55;color:#26332b;">${escaparHtml(p)}</p>`)
    .join('');

  const bloqueCta =
    ctaTexto && ctaUrl
      ? `<p style="margin:20px 0 6px;">
          <a href="${escaparHtml(ctaUrl)}" style="display:inline-block;padding:11px 18px;font-size:14px;font-weight:600;color:#ffffff;background:#2d5a27;text-decoration:none;border-radius:6px;">${escaparHtml(ctaTexto)}</a>
        </p>`
      : '';

  return `<!DOCTYPE html>
<html lang="es">
<head><meta charset="UTF-8"></head>
<body style="margin:0;padding:24px;background:#eef3ee;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #d5e0d7;border-radius:10px;overflow:hidden;">
    <tr>
      <td style="padding:18px 24px;background:#224a38;color:#ffffff;">
        <div style="font-size:18px;font-weight:700;letter-spacing:0.02em;">DOVI S.A.S.</div>
        <div style="font-size:12px;color:#cfe2d3;margin-top:2px;">Plataforma de Gestión de Servicios Agrícolas</div>
      </td>
    </tr>
    <tr>
      <td style="padding:24px;">
        <h2 style="margin:0 0 14px;font-size:18px;color:#163326;">${escaparHtml(titulo)}</h2>
        <p style="margin:0 0 12px;font-size:14px;color:#26332b;">${escaparHtml(saludo)}</p>
        ${bloqueParrafos}
        ${bloqueDetalles}
        ${bloqueCta}
      </td>
    </tr>
    <tr>
      <td style="padding:14px 24px;background:#f4f7f4;border-top:1px solid #e1e8e2;font-size:12px;color:#5f6d64;">
        Mensaje automático enviado por la plataforma web de DOVI S.A.S.
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function logDesarrollo(etiqueta, para, asunto, texto) {
  if (process.env.NODE_ENV === 'production' || process.env.NODE_ENV === 'test') return;
  console.log(`\n=== [CORREO:${etiqueta}] ===`);
  console.log(`Para: ${para}`);
  console.log(`Asunto: ${asunto}`);
  if (texto) console.log(texto);
  console.log('============================\n');
}

async function enviarCorreo({ para, asunto, texto, html, ocultarContenidoEnLog = false }) {
  const destinatario = typeof para === 'string' ? para.trim().toLowerCase() : '';
  if (!destinatario) {
    return { enviado: false, omitido: true, motivo: 'sin_destinatario' };
  }

  if (process.env.NODE_ENV === 'test') {
    return { enviado: false, omitido: true, motivo: 'entorno_test' };
  }

  const textoParaLog = ocultarContenidoEnLog ? '[Contenido sensible omitido en log]' : texto;

  if (esDominioOmitido(destinatario)) {
    logDesarrollo('OMITIDO_DOMINIO_PRUEBA', destinatario, asunto, textoParaLog);
    return { enviado: false, omitido: true, motivo: 'dominio_prueba' };
  }

  if (process.env.MAIL_ENABLED !== 'true') {
    logDesarrollo('SIMULADO_DESHABILITADO', destinatario, asunto, textoParaLog);
    return { enviado: false, omitido: true, motivo: 'deshabilitado' };
  }

  const user = (process.env.MAIL_USER || '').trim();
  const pass = (process.env.MAIL_PASS || '').trim();
  if (!user || !pass) {
    logDesarrollo('OMITIDO_SIN_CREDENCIALES', destinatario, asunto, textoParaLog);
    return { enviado: false, omitido: true, motivo: 'sin_credenciales' };
  }

  const from = (process.env.MAIL_FROM || '').trim() || `DOVI S.A.S. <${user}>`;

  try {
    const transporter = crearTransporter();
    await transporter.sendMail({
      from,
      to: destinatario,
      subject: asunto,
      text: texto,
      html
    });
    return { enviado: true, omitido: false };
  } catch (error) {
    console.error(`[CORREO][SMTP] Error al enviar "${asunto}" a ${destinatario}:`, error.message);
    return { enviado: false, omitido: false, error: error.message };
  }
}

/* ---------- Funciones semánticas del dominio DOVI S.A.S. ---------- */

function resolverEtiquetaRolEmpleado(empleado) {
  if (empleado.es_supervisor === true || empleado.esSupervisor === true) {
    return 'Supervisor';
  }
  const rol = typeof empleado.rol === 'string' ? empleado.rol.trim() : '';
  if (!rol) return 'Empleado';
  const mapa = {
    empleado: 'Empleado',
    supervisor: 'Supervisor'
  };
  return mapa[rol.toLowerCase()] || rol;
}

async function enviarBienvenidaCuenta({
  destinatario,
  nombre,
  nombrePorDefecto,
  asunto,
  titulo,
  descripcionCuenta,
  rolAsignado = null,
  contrasenaTemporal
}) {
  if (!destinatario || !contrasenaTemporal) {
    return { enviado: false, omitido: true, motivo: 'sin_datos' };
  }

  const appUrl = obtenerUrlBase();
  const loginUrl = `${appUrl}/login`;
  const saludoNombre = nombre || nombrePorDefecto;
  const avisoSeguridad =
    'Por seguridad, el sistema te pedirá cambiar esta contraseña temporal por una clave personal al iniciar sesión por primera vez.';

  const detalles = [
    rolAsignado ? { etiqueta: 'Rol asignado', valor: rolAsignado } : null,
    { etiqueta: 'Correo de acceso', valor: destinatario },
    { etiqueta: 'Contraseña temporal', valor: contrasenaTemporal },
    { etiqueta: 'Enlace de ingreso', valor: loginUrl }
  ].filter(Boolean);

  const texto = [
    `Hola ${saludoNombre},`,
    '',
    descripcionCuenta,
    '',
    'Datos de acceso:',
    ...detalles.map((d) => `- ${d.etiqueta}: ${d.valor}`),
    '',
    avisoSeguridad
  ].join('\n');

  const html = construirHtmlCorreo({
    titulo,
    saludo: `Hola ${saludoNombre},`,
    parrafos: [descripcionCuenta, avisoSeguridad],
    detalles,
    ctaTexto: 'Iniciar sesión en DOVI S.A.S.',
    ctaUrl: loginUrl
  });

  return enviarCorreo({
    para: destinatario,
    asunto,
    texto,
    html,
    ocultarContenidoEnLog: true
  });
}

async function notificarBienvenidaCliente(cliente, contrasenaTemporal) {
  if (!cliente) {
    return { enviado: false, omitido: true, motivo: 'sin_datos' };
  }

  return enviarBienvenidaCuenta({
    destinatario: cliente.correo,
    nombre: cliente.nombre,
    nombrePorDefecto: 'Cliente',
    titulo: '¡Bienvenido a la plataforma de DOVI S.A.S.!',
    asunto: 'DOVI S.A.S. | Bienvenido — Credenciales de acceso a tu portal',
    descripcionCuenta:
      'Tu cuenta de cliente en la plataforma web de DOVI S.A.S. ha sido creada. Ya puedes ingresar para consultar tus predios, solicitar servicios agrícolas y hacer seguimiento a tus labores.',
    contrasenaTemporal
  });
}

async function notificarBienvenidaEmpleado(empleado, contrasenaTemporal) {
  if (!empleado) {
    return { enviado: false, omitido: true, motivo: 'sin_datos' };
  }

  return enviarBienvenidaCuenta({
    destinatario: empleado.correo,
    nombre: empleado.nombre,
    nombrePorDefecto: 'Empleado',
    titulo: '¡Bienvenido al equipo operativo de DOVI S.A.S.!',
    asunto: 'DOVI S.A.S. | Bienvenido — Credenciales de acceso para personal de campo',
    descripcionCuenta:
      'Tu cuenta de acceso a la plataforma operativa de DOVI S.A.S. ha sido creada. Desde tu portal podrás consultar las labores asignadas, registrar inicio y finalización de jornada y reportar novedades en campo.',
    rolAsignado: resolverEtiquetaRolEmpleado(empleado),
    contrasenaTemporal
  });
}

async function notificarNuevoProspectoAdmin(prospecto) {
  const adminEmail = (process.env.ADMIN_EMAIL || '').trim();
  if (!adminEmail || !prospecto) return { enviado: false, omitido: true, motivo: 'sin_datos' };

  const base = obtenerUrlBase();
  const titulo = `Nuevo prospecto: ${prospecto.nombre_completo}`;
  const asunto = `DOVI S.A.S. | ${titulo}`;
  const detalles = [
    { etiqueta: 'Interesado', valor: prospecto.nombre_completo },
    { etiqueta: 'Finca / Empresa', valor: prospecto.empresa_o_finca || 'No especificada' },
    { etiqueta: 'Teléfono / WhatsApp', valor: prospecto.telefono },
    { etiqueta: 'Correo', valor: prospecto.correo },
    { etiqueta: 'Municipio', valor: prospecto.municipio || 'No especificado' },
    { etiqueta: 'Servicio de interés', valor: prospecto.servicio_interes || 'No especificado' },
    { etiqueta: 'Mensaje', valor: prospecto.mensaje || 'Sin mensaje adicional' }
  ];

  const texto = [
    'Hola Administrador,',
    '',
    'Se registró un nuevo interesado desde la página pública de DOVI S.A.S.:',
    ...detalles.map((d) => `- ${d.etiqueta}: ${d.valor}`),
    `\nGestionar prospectos: ${base}/admin/prospectos`
  ].join('\n');

  const html = construirHtmlCorreo({
    titulo,
    saludo: 'Hola Administrador,',
    parrafos: ['Se ha registrado un nuevo prospecto interesado en los servicios de DOVI S.A.S.'],
    detalles,
    ctaTexto: 'Ver prospectos en el panel',
    ctaUrl: `${base}/admin/prospectos`
  });

  return enviarCorreo({ para: adminEmail, asunto, texto, html });
}

async function notificarNuevaSolicitudAdmin(solicitud) {
  const adminEmail = (process.env.ADMIN_EMAIL || '').trim();
  if (!adminEmail || !solicitud) return { enviado: false, omitido: true, motivo: 'sin_datos' };

  const base = obtenerUrlBase();
  const rutaSolicitud = solicitud.id
    ? `${base}/admin/solicitudes/${solicitud.id}`
    : `${base}/admin/solicitudes`;
  const titulo = solicitud.servicio
    ? `Nueva solicitud de servicio: ${solicitud.servicio}`
    : 'Nueva solicitud de servicio';
  const asunto = solicitud.predio
    ? `DOVI S.A.S. | ${titulo} — ${solicitud.predio}`
    : `DOVI S.A.S. | ${titulo}`;
  const detalles = [
    { etiqueta: 'Cliente', valor: solicitud.cliente_nombre || solicitud.cliente },
    { etiqueta: 'Servicio', valor: solicitud.servicio },
    { etiqueta: 'Predio', valor: solicitud.predio },
    { etiqueta: 'Fecha solicitada', valor: solicitud.fecha_deseada }
  ];

  const texto = [
    'Hola Administrador,',
    '',
    `El cliente ${solicitud.cliente_nombre || solicitud.cliente} registró una nueva solicitud de servicio:`,
    ...detalles.filter((d) => d && d.valor).map((d) => `- ${d.etiqueta}: ${d.valor}`),
    `\nRevisar solicitud: ${rutaSolicitud}`
  ].join('\n');

  const html = construirHtmlCorreo({
    titulo,
    saludo: 'Hola Administrador,',
    parrafos: ['Se recibió una nueva solicitud de servicio pendiente de revisión.'],
    detalles,
    ctaTexto: 'Revisar solicitud',
    ctaUrl: rutaSolicitud
  });

  return enviarCorreo({ para: adminEmail, asunto, texto, html });
}

async function notificarCambioEstadoSolicitudCliente(cliente, solicitud) {
  if (!cliente || !cliente.correo || !solicitud) {
    return { enviado: false, omitido: true, motivo: 'sin_datos' };
  }

  const base = obtenerUrlBase();
  const rutaSeguimiento = solicitud.id
    ? `${base}/cliente/solicitudes/${solicitud.id}`
    : `${base}/cliente/solicitudes`;
  const accion = solicitud.accion || solicitud.estado;
  const etiquetas = {
    APROBADA: 'aprobada',
    REAGENDADA: 'reagendada y aprobada',
    RECHAZADA: 'rechazada'
  };
  const estadoTexto = etiquetas[accion] || String(accion || '').toLowerCase();
  const titulo = `Tu solicitud de servicio fue ${estadoTexto}`;
  const asunto = solicitud.servicio
    ? `DOVI S.A.S. | Solicitud de ${solicitud.servicio} ${estadoTexto}`
    : `DOVI S.A.S. | ${titulo}`;

  const detalles = [
    { etiqueta: 'Servicio', valor: solicitud.servicio },
    { etiqueta: 'Predio', valor: solicitud.predio },
    { etiqueta: 'Fecha', valor: solicitud.fecha_deseada },
    { etiqueta: 'Estado', valor: estadoTexto.toUpperCase() },
    solicitud.motivo ? { etiqueta: 'Motivo / Nota', valor: solicitud.motivo } : null
  ];

  const fechaResumen = solicitud.fecha_deseada ? ` para el ${solicitud.fecha_deseada}` : '';
  const texto = [
    `Hola ${cliente.nombre || 'Cliente'},`,
    '',
    `Te informamos que tu solicitud de "${solicitud.servicio}" en ${solicitud.predio}${fechaResumen} fue ${estadoTexto}.`,
    solicitud.motivo ? `Motivo / Nota administrativa: ${solicitud.motivo}` : '',
    `\nVer seguimiento: ${rutaSeguimiento}`
  ]
    .filter(Boolean)
    .join('\n');

  const html = construirHtmlCorreo({
    titulo,
    saludo: `Hola ${cliente.nombre || 'Cliente'},`,
    parrafos: [`Te informamos que tu solicitud de servicio fue ${estadoTexto} por el equipo de DOVI S.A.S.`],
    detalles,
    ctaTexto: 'Ver seguimiento en mi portal',
    ctaUrl: rutaSeguimiento
  });

  return enviarCorreo({ para: cliente.correo, asunto, texto, html });
}

async function notificarLaborAsignadaEmpleado(empleado, labor) {
  if (!empleado || !empleado.correo || !labor) {
    return { enviado: false, omitido: true, motivo: 'sin_datos' };
  }

  const base = obtenerUrlBase();
  const rutaLabor = labor.id
    ? `${base}/empleado/labores/${labor.id}`
    : `${base}/empleado`;
  const titulo = labor.servicio
    ? `Labor asignada: ${labor.servicio}`
    : 'Nueva labor asignada';
  const asunto = labor.predio
    ? `DOVI S.A.S. | ${titulo} — ${labor.predio}`
    : `DOVI S.A.S. | ${titulo}`;
  const detalles = [
    { etiqueta: 'Servicio', valor: labor.servicio },
    { etiqueta: 'Finca / Predio', valor: labor.predio },
    { etiqueta: 'Fecha programada', valor: labor.fecha_programada },
    { etiqueta: 'Hora programada', valor: labor.hora_programada }
  ];

  const texto = [
    `Hola ${empleado.nombre || 'Empleado'},`,
    '',
    'Tienes asignada una nueva labor en campo:',
    ...detalles.filter((d) => d && d.valor).map((d) => `- ${d.etiqueta}: ${d.valor}`),
    `\nAbrir labor en tu portal móvil: ${rutaLabor}`
  ].join('\n');

  const html = construirHtmlCorreo({
    titulo,
    saludo: `Hola ${empleado.nombre || 'Empleado'},`,
    parrafos: ['Has sido asignado a una orden de labor en campo. Revisa los detalles antes de iniciar la jornada.'],
    detalles,
    ctaTexto: 'Abrir mi labor',
    ctaUrl: rutaLabor
  });

  return enviarCorreo({ para: empleado.correo, asunto, texto, html });
}

async function notificarCambioLaborCliente(cliente, labor, evento) {
  if (!cliente || !cliente.correo || !labor) {
    return { enviado: false, omitido: true, motivo: 'sin_datos' };
  }

  const base = obtenerUrlBase();
  const rutaSeguimiento = labor.solicitud_id
    ? `${base}/cliente/solicitudes/${labor.solicitud_id}`
    : `${base}/cliente/solicitudes`;
  const clave = String(evento || '').toUpperCase();
  const referencia = [labor.servicio, labor.predio].filter(Boolean).join(' en ');
  const sufijo = referencia ? ` — ${referencia}` : '';

  const textosEvento = {
    PROGRAMADA: {
      titulo: `Labor programada${sufijo}`,
      intro: 'Tu servicio ya tiene fecha, hora y cuadrilla asignadas.'
    },
    INICIADA: {
      titulo: `Tu servicio está en proceso${sufijo}`,
      intro: 'La cuadrilla de DOVI S.A.S. ya inició la ejecución de la labor en tu predio.'
    },
    COMPLETADA: {
      titulo: `Servicio finalizado${sufijo}`,
      intro: 'La labor fue finalizada en campo. Puedes consultar el resumen y novedades en tu portal.'
    },
    CANCELADA: {
      titulo: `Labor cancelada${sufijo}`,
      intro: 'La programación de esta labor fue cancelada por administración.'
    }
  };

  const info = textosEvento[clave] || {
    titulo: `Actualización de servicio${sufijo}`,
    intro: 'Hubo una actualización en el estado de tu servicio.'
  };

  const fechaHora = [labor.fecha_programada, labor.hora_programada].filter(Boolean).join(' ');
  const detalles = [
    { etiqueta: 'Servicio', valor: labor.servicio },
    { etiqueta: 'Predio', valor: labor.predio },
    { etiqueta: 'Fecha programada', valor: fechaHora },
    labor.motivo ? { etiqueta: 'Motivo', valor: labor.motivo } : null
  ];

  const texto = [
    `Hola ${cliente.nombre || 'Cliente'},`,
    '',
    info.intro,
    ...detalles.filter((d) => d && d.valor).map((d) => `- ${d.etiqueta}: ${d.valor}`),
    `\nVer seguimiento en tiempo real: ${rutaSeguimiento}`
  ].join('\n');

  const html = construirHtmlCorreo({
    titulo: info.titulo,
    saludo: `Hola ${cliente.nombre || 'Cliente'},`,
    parrafos: [info.intro],
    detalles,
    ctaTexto: 'Ver seguimiento en tiempo real',
    ctaUrl: rutaSeguimiento
  });

  return enviarCorreo({ para: cliente.correo, asunto: `DOVI S.A.S. | ${info.titulo}`, texto, html });
}

async function notificarNovedadAdmin(labor, novedad, empleado) {
  const adminEmail = (process.env.ADMIN_EMAIL || '').trim();
  if (!adminEmail || !labor || !novedad) return { enviado: false, omitido: true, motivo: 'sin_datos' };

  const base = obtenerUrlBase();
  const rutaLabor = labor.id
    ? `${base}/admin/labores/${labor.id}`
    : `${base}/admin/labores`;
  const autor = (empleado && empleado.nombre) || 'Empleado de campo';
  const comentario = typeof novedad === 'string' ? novedad : novedad.comentario;
  const referencia = [labor.servicio, labor.predio].filter(Boolean).join(' en ');
  const titulo = referencia ? `Novedad en campo — ${referencia}` : 'Novedad reportada en campo';
  const asunto = `DOVI S.A.S. | ${titulo}`;
  const detalles = [
    { etiqueta: 'Servicio', valor: labor.servicio },
    { etiqueta: 'Predio', valor: labor.predio },
    labor.fecha_programada ? { etiqueta: 'Fecha programada', valor: labor.fecha_programada } : null,
    { etiqueta: 'Reportado por', valor: autor },
    { etiqueta: 'Novedad', valor: comentario }
  ];

  const texto = [
    'Hola Administrador,',
    '',
    `${autor} registró una novedad de campo:`,
    ...detalles.filter((d) => d && d.valor).map((d) => `- ${d.etiqueta}: ${d.valor}`),
    `\nVer detalle de la labor: ${rutaLabor}`
  ].join('\n');

  const html = construirHtmlCorreo({
    titulo,
    saludo: 'Hola Administrador,',
    parrafos: ['Se ha registrado una nueva novedad de avance desde el portal móvil de campo.'],
    detalles,
    ctaTexto: 'Ver detalle de la labor',
    ctaUrl: rutaLabor
  });

  return enviarCorreo({ para: adminEmail, asunto, texto, html });
}

async function enviarRecuperacionClave({ para, nombre, enlace, minutos }) {
  const titulo = 'Restablecimiento de contraseña';
  const asunto = `DOVI S.A.S. | ${titulo}`;
  const texto = [
    `Hola ${nombre || 'Usuario'},`,
    '',
    'Recibimos una solicitud para restablecer tu contraseña en la plataforma de DOVI S.A.S.',
    `Abre el siguiente enlace dentro de los próximos ${minutos} minutos:`,
    '',
    enlace,
    '',
    'Este enlace es de un solo uso. Si no solicitaste este cambio, puedes ignorar este mensaje.'
  ].join('\n');

  const html = construirHtmlCorreo({
    titulo,
    saludo: `Hola ${nombre || 'Usuario'},`,
    parrafos: [
      'Recibimos una solicitud para restablecer tu contraseña en la plataforma de DOVI S.A.S.',
      `El enlace es de un solo uso y caduca en ${minutos} minutos. Si no solicitaste este cambio, puedes ignorar este mensaje.`
    ],
    ctaTexto: 'Restablecer mi contraseña',
    ctaUrl: enlace
  });

  return enviarCorreo({ para, asunto, texto, html, ocultarContenidoEnLog: true });
}

module.exports = {
  enviarCorreo,
  esDominioOmitido,
  notificarBienvenidaCliente,
  notificarBienvenidaEmpleado,
  notificarNuevoProspectoAdmin,
  notificarNuevaSolicitudAdmin,
  notificarCambioEstadoSolicitudCliente,
  notificarLaborAsignadaEmpleado,
  notificarCambioLaborCliente,
  notificarNovedadAdmin,
  enviarRecuperacionClave
};
