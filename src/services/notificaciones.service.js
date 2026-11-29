const Notificacion = require('../models/notificacion.model');
const Prospecto = require('../models/prospecto.model');
const { enviarNotificacionEvento } = require('./correo');

async function registrarYEnviar({ usuarioId, correo, nombre, tipo, titulo, mensaje, enlace }) {
  try {
    await Notificacion.crear({ usuarioId, tipo, titulo, mensaje, enlace });
  } catch (error) {
    console.error('[NOTIFICACION][BD]', error.message);
  }

  if (!correo) return;
  try {
    await enviarNotificacionEvento({
      para: correo,
      nombre: nombre || 'Usuario',
      asunto: titulo,
      cuerpo: mensaje
    });
  } catch (error) {
    console.error('[NOTIFICACION][CORREO]', error.message);
  }
}

async function notificarNuevaSolicitud(solicitudId) {
  try {
    const [ctx, admins] = await Promise.all([
      Notificacion.obtenerContextoSolicitud(solicitudId),
      Notificacion.listarAdminsActivos()
    ]);
    if (!ctx || admins.length === 0) return;

    const titulo = `Nueva solicitud #${ctx.id}`;
    const mensaje = `${ctx.cliente_nombre} solicitó "${ctx.servicio}" en ${ctx.predio} para el ${ctx.fecha_deseada}.`;

    await Promise.all(
      admins.map((admin) =>
        registrarYEnviar({
          usuarioId: admin.id,
          correo: admin.correo,
          nombre: admin.nombre,
          tipo: 'SOLICITUD_ESTADO',
          titulo,
          mensaje,
          enlace: `/admin/solicitudes/${ctx.id}`
        })
      )
    );
  } catch (error) {
    console.error('[NOTIFICACION][NUEVA_SOLICITUD]', error.message);
  }
}

async function notificarResolucionSolicitud({ solicitudId, accion, motivo }) {
  try {
    const ctx = await Notificacion.obtenerContextoSolicitud(solicitudId);
    if (!ctx || !ctx.cliente_activo) return;

    const textos = {
      APROBADA: {
        titulo: `Solicitud #${ctx.id} aprobada`,
        mensaje: `Tu solicitud de "${ctx.servicio}" en ${ctx.predio} fue aprobada para el ${ctx.fecha_deseada}.`
      },
      REAGENDADA: {
        titulo: `Solicitud #${ctx.id} reagendada y aprobada`,
        mensaje: `Tu solicitud de "${ctx.servicio}" en ${ctx.predio} fue reagendada y aprobada para el ${ctx.fecha_deseada}.`
      },
      RECHAZADA: {
        titulo: `Solicitud #${ctx.id} rechazada`,
        mensaje: `Tu solicitud de "${ctx.servicio}" en ${ctx.predio} fue rechazada.${motivo ? ' Motivo: ' + motivo : ''}`
      }
    };

    const datos = textos[accion];
    if (!datos) return;

    await registrarYEnviar({
      usuarioId: ctx.cliente_id,
      correo: ctx.cliente_correo,
      nombre: ctx.cliente_nombre,
      tipo: 'SOLICITUD_ESTADO',
      titulo: datos.titulo,
      mensaje: datos.mensaje,
      enlace: `/cliente/solicitudes/${ctx.id}`
    });
  } catch (error) {
    console.error('[NOTIFICACION][RESOLUCION_SOLICITUD]', error.message);
  }
}

async function notificarLaborProgramada(laborId) {
  try {
    const ctx = await Notificacion.obtenerContextoLabor(laborId);
    if (!ctx) return;

    const tareas = [];

    if (ctx.cliente_activo) {
      tareas.push(
        registrarYEnviar({
          usuarioId: ctx.cliente_id,
          correo: ctx.cliente_correo,
          nombre: ctx.cliente_nombre,
          tipo: 'LABOR_ESTADO',
          titulo: `Labor programada para solicitud #${ctx.solicitud_id}`,
          mensaje: `Tu servicio "${ctx.servicio}" en ${ctx.predio} fue programado para el ${ctx.fecha_programada} a las ${ctx.hora_programada}.`,
          enlace: `/cliente/solicitudes/${ctx.solicitud_id}`
        })
      );
    }

    ctx.cuadrilla.forEach((emp) => {
      tareas.push(
        registrarYEnviar({
          usuarioId: emp.id,
          correo: emp.correo,
          nombre: emp.nombre,
          tipo: 'LABOR_ASIGNADA',
          titulo: `Nueva labor asignada #${ctx.id}`,
          mensaje: `Tienes asignado "${ctx.servicio}" en ${ctx.predio} el ${ctx.fecha_programada} a las ${ctx.hora_programada}.`,
          enlace: `/empleado/labores/${ctx.id}`
        })
      );
    });

    await Promise.all(tareas);
  } catch (error) {
    console.error('[NOTIFICACION][LABOR_PROGRAMADA]', error.message);
  }
}

async function notificarCuadrillaActualizada(laborId) {
  try {
    const ctx = await Notificacion.obtenerContextoLabor(laborId);
    if (!ctx) return;

    await Promise.all(
      ctx.cuadrilla.map((emp) =>
        registrarYEnviar({
          usuarioId: emp.id,
          correo: emp.correo,
          nombre: emp.nombre,
          tipo: 'LABOR_ASIGNADA',
          titulo: `Asignación en labor #${ctx.id}`,
          mensaje: `Formas parte de la cuadrilla para "${ctx.servicio}" en ${ctx.predio} (${ctx.fecha_programada} ${ctx.hora_programada}).`,
          enlace: `/empleado/labores/${ctx.id}`
        })
      )
    );
  } catch (error) {
    console.error('[NOTIFICACION][CUADRILLA_ACTUALIZADA]', error.message);
  }
}

async function notificarLaborIniciada(laborId) {
  try {
    const ctx = await Notificacion.obtenerContextoLabor(laborId);
    if (!ctx || !ctx.cliente_activo) return;

    await registrarYEnviar({
      usuarioId: ctx.cliente_id,
      correo: ctx.cliente_correo,
      nombre: ctx.cliente_nombre,
      tipo: 'LABOR_ESTADO',
      titulo: `Servicio en proceso — Solicitud #${ctx.solicitud_id}`,
      mensaje: `La cuadrilla inició "${ctx.servicio}" en tu predio ${ctx.predio}. Puedes ver el avance en tiempo real.`,
      enlace: `/cliente/solicitudes/${ctx.solicitud_id}`
    });
  } catch (error) {
    console.error('[NOTIFICACION][LABOR_INICIADA]', error.message);
  }
}

async function notificarLaborFinalizada(laborId) {
  try {
    const [ctx, admins] = await Promise.all([
      Notificacion.obtenerContextoLabor(laborId),
      Notificacion.listarAdminsActivos()
    ]);
    if (!ctx) return;

    const tareas = [];

    if (ctx.cliente_activo) {
      tareas.push(
        registrarYEnviar({
          usuarioId: ctx.cliente_id,
          correo: ctx.cliente_correo,
          nombre: ctx.cliente_nombre,
          tipo: 'LABOR_ESTADO',
          titulo: `Servicio finalizado — Solicitud #${ctx.solicitud_id}`,
          mensaje: `Se finalizó "${ctx.servicio}" en tu predio ${ctx.predio}. Consulta el detalle y novedades en tu portal.`,
          enlace: `/cliente/solicitudes/${ctx.solicitud_id}`
        })
      );
    }

    admins.forEach((admin) => {
      tareas.push(
        registrarYEnviar({
          usuarioId: admin.id,
          correo: admin.correo,
          nombre: admin.nombre,
          tipo: 'LABOR_ESTADO',
          titulo: `Labor #${ctx.id} finalizada en campo`,
          mensaje: `La cuadrilla finalizó "${ctx.servicio}" en ${ctx.predio} (Cliente: ${ctx.cliente_nombre}).`,
          enlace: `/admin/labores/${ctx.id}`
        })
      );
    });

    await Promise.all(tareas);
  } catch (error) {
    console.error('[NOTIFICACION][LABOR_FINALIZADA]', error.message);
  }
}

async function notificarLaborCancelada({ laborId, motivo }) {
  try {
    const ctx = await Notificacion.obtenerContextoLabor(laborId);
    if (!ctx) return;

    const tareas = [];
    if (ctx.cliente_activo) {
      tareas.push(
        registrarYEnviar({
          usuarioId: ctx.cliente_id,
          correo: ctx.cliente_correo,
          nombre: ctx.cliente_nombre,
          tipo: 'LABOR_ESTADO',
          titulo: `Labor cancelada — Solicitud #${ctx.solicitud_id}`,
          mensaje: `La programación de "${ctx.servicio}" en ${ctx.predio} fue cancelada.${motivo ? ' Motivo: ' + motivo : ''}`,
          enlace: `/cliente/solicitudes/${ctx.solicitud_id}`
        })
      );
    }

    ctx.cuadrilla.forEach((emp) => {
      tareas.push(
        registrarYEnviar({
          usuarioId: emp.id,
          correo: emp.correo,
          nombre: emp.nombre,
          tipo: 'LABOR_ESTADO',
          titulo: `Labor #${ctx.id} cancelada`,
          mensaje: `La labor "${ctx.servicio}" en ${ctx.predio} (${ctx.fecha_programada}) fue cancelada por administración.`,
          enlace: `/empleado/labores/${ctx.id}`
        })
      );
    });

    await Promise.all(tareas);
  } catch (error) {
    console.error('[NOTIFICACION][LABOR_CANCELADA]', error.message);
  }
}

async function notificarNuevoProspecto(prospectoId) {
  try {
    const [prospecto, admins] = await Promise.all([
      Prospecto.buscarPorId(prospectoId),
      Notificacion.listarAdminsActivos()
    ]);
    if (!prospecto || admins.length === 0) return;

    const origen = prospecto.empresa_o_finca ? ` (${prospecto.empresa_o_finca})` : '';
    const servicio = prospecto.servicio_interes ? ` — Interés: ${prospecto.servicio_interes}` : '';
    const titulo = `Nuevo prospecto: ${prospecto.nombre_completo}`;
    const mensaje = `${prospecto.nombre_completo}${origen} solicitó información desde la web. Tel: ${prospecto.telefono}, Correo: ${prospecto.correo}${servicio}.`;

    await Promise.all(
      admins.map((admin) =>
        registrarYEnviar({
          usuarioId: admin.id,
          correo: admin.correo,
          nombre: admin.nombre,
          tipo: 'SISTEMA',
          titulo,
          mensaje,
          enlace: '/admin/prospectos'
        })
      )
    );
  } catch (error) {
    console.error('[NOTIFICACION][NUEVO_PROSPECTO]', error.message);
  }
}

module.exports = {
  notificarNuevaSolicitud,
  notificarResolucionSolicitud,
  notificarLaborProgramada,
  notificarCuadrillaActualizada,
  notificarLaborIniciada,
  notificarLaborFinalizada,
  notificarLaborCancelada,
  notificarNuevoProspecto
};
