const nodemailer = require('nodemailer');

const DOMINIOS_OMITIDOS = /\.(test|example|local)$/i;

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
  return (process.env.APP_URL || '').trim().replace(/\/+$/, '');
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

async function enviarCorreo({ para, asunto, texto, html }) {
  const destinatario = typeof para === 'string' ? para.trim().toLowerCase() : '';
  if (!destinatario) {
    return { enviado: false, omitido: true, motivo: 'sin_destinatario' };
  }

  if (process.env.NODE_ENV === 'test') {
    return { enviado: false, omitido: true, motivo: 'entorno_test' };
  }

  if (esDominioOmitido(destinatario)) {
    logDesarrollo('OMITIDO_DOMINIO_PRUEBA', destinatario, asunto, texto);
    return { enviado: false, omitido: true, motivo: 'dominio_prueba' };
  }

  if (process.env.MAIL_ENABLED !== 'true') {
    logDesarrollo('SIMULADO_DESHABILITADO', destinatario, asunto, texto);
    return { enviado: false, omitido: true, motivo: 'deshabilitado' };
  }

  const user = (process.env.MAIL_USER || '').trim();
  const pass = (process.env.MAIL_PASS || '').trim();
  if (!user || !pass) {
    logDesarrollo('OMITIDO_SIN_CREDENCIALES', destinatario, asunto, texto);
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
    base ? `\nGestionar prospectos: ${base}/admin/prospectos` : ''
  ].join('\n');

  const html = construirHtmlCorreo({
    titulo,
    saludo: 'Hola Administrador,',
    parrafos: ['Se ha registrado un nuevo prospecto interesado en los servicios de DOVI S.A.S.'],
    detalles,
    ctaTexto: base ? 'Ver prospectos en el panel' : null,
    ctaUrl: base ? `${base}/admin/prospectos` : null
  });

  return enviarCorreo({ para: adminEmail, asunto, texto, html });
}

async function notificarNuevaSolicitudAdmin(solicitud) {
  const adminEmail = (process.env.ADMIN_EMAIL || '').trim();
  if (!adminEmail || !solicitud) return { enviado: false, omitido: true, motivo: 'sin_datos' };

  const base = obtenerUrlBase();
  const titulo = `Nueva solicitud de servicio #${solicitud.id}`;
  const asunto = `DOVI S.A.S. | ${titulo}`;
  const detalles = [
    { etiqueta: 'Solicitud', valor: `#${solicitud.id}` },
    { etiqueta: 'Cliente', valor: solicitud.cliente_nombre || solicitud.cliente },
    { etiqueta: 'Predio', valor: solicitud.predio },
    { etiqueta: 'Servicio', valor: solicitud.servicio },
    { etiqueta: 'Fecha solicitada', valor: solicitud.fecha_deseada }
  ];

  const texto = [
    'Hola Administrador,',
    '',
    `El cliente ${solicitud.cliente_nombre || solicitud.cliente} creó la solicitud #${solicitud.id}:`,
    ...detalles.map((d) => `- ${d.etiqueta}: ${d.valor}`),
    base ? `\nRevisar solicitud: ${base}/admin/solicitudes/${solicitud.id}` : ''
  ].join('\n');

  const html = construirHtmlCorreo({
    titulo,
    saludo: 'Hola Administrador,',
    parrafos: ['Se recibió una nueva solicitud de servicio pendiente de revisión.'],
    detalles,
    ctaTexto: base ? 'Revisar solicitud' : null,
    ctaUrl: base ? `${base}/admin/solicitudes/${solicitud.id}` : null
  });

  return enviarCorreo({ para: adminEmail, asunto, texto, html });
}

async function notificarCambioEstadoSolicitudCliente(cliente, solicitud) {
  if (!cliente || !cliente.correo || !solicitud) {
    return { enviado: false, omitido: true, motivo: 'sin_datos' };
  }

  const base = obtenerUrlBase();
  const accion = solicitud.accion || solicitud.estado;
  const etiquetas = {
    APROBADA: 'aprobada',
    REAGENDADA: 'reagendada y aprobada',
    RECHAZADA: 'rechazada'
  };
  const estadoTexto = etiquetas[accion] || String(accion || '').toLowerCase();
  const titulo = `Tu solicitud #${solicitud.id} fue ${estadoTexto}`;
  const asunto = `DOVI S.A.S. | Solicitud #${solicitud.id} ${estadoTexto}`;

  const detalles = [
    { etiqueta: 'Solicitud', valor: `#${solicitud.id}` },
    { etiqueta: 'Servicio', valor: solicitud.servicio },
    { etiqueta: 'Predio', valor: solicitud.predio },
    { etiqueta: 'Fecha', valor: solicitud.fecha_deseada },
    { etiqueta: 'Estado', valor: estadoTexto.toUpperCase() },
    solicitud.motivo ? { etiqueta: 'Motivo / Nota', valor: solicitud.motivo } : null
  ];

  const texto = [
    `Hola ${cliente.nombre || 'Cliente'},`,
    '',
    `Te informamos que tu solicitud #${solicitud.id} de "${solicitud.servicio}" en ${solicitud.predio} fue ${estadoTexto}.`,
    solicitud.motivo ? `Motivo / Nota administrativa: ${solicitud.motivo}` : '',
    base ? `\nVer seguimiento: ${base}/cliente/solicitudes/${solicitud.id}` : ''
  ]
    .filter(Boolean)
    .join('\n');

  const html = construirHtmlCorreo({
    titulo,
    saludo: `Hola ${cliente.nombre || 'Cliente'},`,
    parrafos: [`Te informamos que tu solicitud de servicio fue ${estadoTexto} por el equipo de DOVI S.A.S.`],
    detalles,
    ctaTexto: base ? 'Ver seguimiento en mi portal' : null,
    ctaUrl: base ? `${base}/cliente/solicitudes/${solicitud.id}` : null
  });

  return enviarCorreo({ para: cliente.correo, asunto, texto, html });
}

async function notificarLaborAsignadaEmpleado(empleado, labor) {
  if (!empleado || !empleado.correo || !labor) {
    return { enviado: false, omitido: true, motivo: 'sin_datos' };
  }

  const base = obtenerUrlBase();
  const titulo = `Labor asignada #${labor.id}: ${labor.servicio}`;
  const asunto = `DOVI S.A.S. | ${titulo}`;
  const detalles = [
    { etiqueta: 'Orden de labor', valor: `#${labor.id}` },
    { etiqueta: 'Servicio', valor: labor.servicio },
    { etiqueta: 'Finca / Predio', valor: labor.predio },
    { etiqueta: 'Fecha programada', valor: labor.fecha_programada },
    { etiqueta: 'Hora programada', valor: labor.hora_programada }
  ];

  const texto = [
    `Hola ${empleado.nombre || 'Empleado'},`,
    '',
    `Tienes asignada la labor #${labor.id}:`,
    ...detalles.map((d) => `- ${d.etiqueta}: ${d.valor}`),
    base ? `\nAbrir labor en tu portal móvil: ${base}/empleado/labores/${labor.id}` : ''
  ].join('\n');

  const html = construirHtmlCorreo({
    titulo,
    saludo: `Hola ${empleado.nombre || 'Empleado'},`,
    parrafos: ['Has sido asignado a una orden de labor en campo. Revisa los detalles antes de iniciar la jornada.'],
    detalles,
    ctaTexto: base ? 'Abrir mi labor' : null,
    ctaUrl: base ? `${base}/empleado/labores/${labor.id}` : null
  });

  return enviarCorreo({ para: empleado.correo, asunto, texto, html });
}

async function notificarCambioLaborCliente(cliente, labor, evento) {
  if (!cliente || !cliente.correo || !labor) {
    return { enviado: false, omitido: true, motivo: 'sin_datos' };
  }

  const base = obtenerUrlBase();
  const clave = String(evento || '').toUpperCase();
  const textosEvento = {
    PROGRAMADA: {
      titulo: `Labor programada para tu solicitud #${labor.solicitud_id}`,
      intro: 'Tu servicio ya tiene fecha, hora y cuadrilla asignadas.'
    },
    INICIADA: {
      titulo: `Tu servicio está en proceso — Solicitud #${labor.solicitud_id}`,
      intro: 'La cuadrilla de DOVI S.A.S. ya inició la ejecución de la labor en tu predio.'
    },
    COMPLETADA: {
      titulo: `Servicio finalizado — Solicitud #${labor.solicitud_id}`,
      intro: 'La labor fue finalizada en campo. Puedes consultar el resumen y novedades en tu portal.'
    },
    CANCELADA: {
      titulo: `Labor cancelada — Solicitud #${labor.solicitud_id}`,
      intro: 'La programación de esta labor fue cancelada por administración.'
    }
  };

  const info = textosEvento[clave] || {
    titulo: `Actualización de servicio — Solicitud #${labor.solicitud_id}`,
    intro: 'Hubo una actualización en el estado de tu servicio.'
  };

  const detalles = [
    { etiqueta: 'Solicitud', valor: `#${labor.solicitud_id}` },
    { etiqueta: 'Orden de labor', valor: `#${labor.id}` },
    { etiqueta: 'Servicio', valor: labor.servicio },
    { etiqueta: 'Predio', valor: labor.predio },
    { etiqueta: 'Fecha programada', valor: `${labor.fecha_programada} ${labor.hora_programada}` },
    labor.motivo ? { etiqueta: 'Motivo', valor: labor.motivo } : null
  ];

  const texto = [
    `Hola ${cliente.nombre || 'Cliente'},`,
    '',
    info.intro,
    ...detalles.filter(Boolean).map((d) => `- ${d.etiqueta}: ${d.valor}`),
    base ? `\nVer seguimiento en tiempo real: ${base}/cliente/solicitudes/${labor.solicitud_id}` : ''
  ].join('\n');

  const html = construirHtmlCorreo({
    titulo: info.titulo,
    saludo: `Hola ${cliente.nombre || 'Cliente'},`,
    parrafos: [info.intro],
    detalles,
    ctaTexto: base ? 'Ver seguimiento en tiempo real' : null,
    ctaUrl: base ? `${base}/cliente/solicitudes/${labor.solicitud_id}` : null
  });

  return enviarCorreo({ para: cliente.correo, asunto: `DOVI S.A.S. | ${info.titulo}`, texto, html });
}

async function notificarNovedadAdmin(labor, novedad, empleado) {
  const adminEmail = (process.env.ADMIN_EMAIL || '').trim();
  if (!adminEmail || !labor || !novedad) return { enviado: false, omitido: true, motivo: 'sin_datos' };

  const base = obtenerUrlBase();
  const autor = (empleado && empleado.nombre) || 'Empleado de campo';
  const comentario = typeof novedad === 'string' ? novedad : novedad.comentario;
  const titulo = `Novedad en campo — Labor #${labor.id}`;
  const asunto = `DOVI S.A.S. | ${titulo}`;
  const detalles = [
    { etiqueta: 'Labor', valor: `#${labor.id}` },
    { etiqueta: 'Servicio', valor: labor.servicio },
    { etiqueta: 'Predio', valor: labor.predio },
    { etiqueta: 'Reportado por', valor: autor },
    { etiqueta: 'Novedad', valor: comentario }
  ];

  const texto = [
    'Hola Administrador,',
    '',
    `${autor} registró una novedad de campo en la labor #${labor.id}:`,
    ...detalles.map((d) => `- ${d.etiqueta}: ${d.valor}`),
    base ? `\nVer detalle de la labor: ${base}/admin/labores/${labor.id}` : ''
  ].join('\n');

  const html = construirHtmlCorreo({
    titulo,
    saludo: 'Hola Administrador,',
    parrafos: ['Se ha registrado una nueva novedad de avance desde el portal móvil de campo.'],
    detalles,
    ctaTexto: base ? 'Ver detalle de la labor' : null,
    ctaUrl: base ? `${base}/admin/labores/${labor.id}` : null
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

  return enviarCorreo({ para, asunto, texto, html });
}

module.exports = {
  enviarCorreo,
  esDominioOmitido,
  notificarNuevoProspectoAdmin,
  notificarNuevaSolicitudAdmin,
  notificarCambioEstadoSolicitudCliente,
  notificarLaborAsignadaEmpleado,
  notificarCambioLaborCliente,
  notificarNovedadAdmin,
  enviarRecuperacionClave
};
