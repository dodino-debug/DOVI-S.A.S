const Notificacion = require('../models/notificacion.model');
const Prospecto = require('../models/prospecto.model');
const correoService = require('./correo.service');

async function registrarNotificacionInterna({ usuarioId, tipo, titulo, mensaje, enlace }) {
  try {
    await Notificacion.crear({ usuarioId, tipo, titulo, mensaje, enlace });
  } catch (error) {
    console.error('[NOTIFICACION][BD]', error.message);
  }
}

async function notificarNuevaSolicitud(solicitudId) {
  try {
    const [ctx, admins] = await Promise.all([
      Notificacion.obtenerContextoSolicitud(solicitudId),
      Notificacion.listarAdminsActivos()
    ]);
    if (!ctx) return;

    const titulo = `Nueva solicitud #${ctx.id}`;
    const mensaje = `${ctx.cliente_nombre} solicitó "${ctx.servicio}" en ${ctx.predio} para el ${ctx.fecha_deseada}.`;

    await Promise.all([
      ...admins.map((admin) =>
        registrarNotificacionInterna({
          usuarioId: admin.id,
          tipo: 'SOLICITUD_ESTADO',
          titulo,
          mensaje,
          enlace: `/admin/solicitudes/${ctx.id}`
        })
      ),
      correoService.notificarNuevaSolicitudAdmin(ctx)
    ]);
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

    await Promise.all([
      registrarNotificacionInterna({
        usuarioId: ctx.cliente_id,
        tipo: 'SOLICITUD_ESTADO',
        titulo: datos.titulo,
        mensaje: datos.mensaje,
        enlace: `/cliente/solicitudes/${ctx.id}`
      }),
      correoService.notificarCambioEstadoSolicitudCliente(
        { nombre: ctx.cliente_nombre, correo: ctx.cliente_correo },
        { ...ctx, accion, motivo }
      )
    ]);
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
        registrarNotificacionInterna({
          usuarioId: ctx.cliente_id,
          tipo: 'LABOR_ESTADO',
          titulo: `Labor programada para solicitud #${ctx.solicitud_id}`,
          mensaje: `Tu servicio "${ctx.servicio}" en ${ctx.predio} fue programado para el ${ctx.fecha_programada} a las ${ctx.hora_programada}.`,
          enlace: `/cliente/solicitudes/${ctx.solicitud_id}`
        }),
        correoService.notificarCambioLaborCliente(
          { nombre: ctx.cliente_nombre, correo: ctx.cliente_correo },
          ctx,
          'PROGRAMADA'
        )
      );
    }

    ctx.cuadrilla.forEach((emp) => {
      tareas.push(
        registrarNotificacionInterna({
          usuarioId: emp.id,
          tipo: 'LABOR_ASIGNADA',
          titulo: `Nueva labor asignada #${ctx.id}`,
          mensaje: `Tienes asignado "${ctx.servicio}" en ${ctx.predio} el ${ctx.fecha_programada} a las ${ctx.hora_programada}.`,
          enlace: `/empleado/labores/${ctx.id}`
        }),
        correoService.notificarLaborAsignadaEmpleado(emp, ctx)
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

    const tareas = [];
    ctx.cuadrilla.forEach((emp) => {
      tareas.push(
        registrarNotificacionInterna({
          usuarioId: emp.id,
          tipo: 'LABOR_ASIGNADA',
          titulo: `Asignación en labor #${ctx.id}`,
          mensaje: `Formas parte de la cuadrilla para "${ctx.servicio}" en ${ctx.predio} (${ctx.fecha_programada} ${ctx.hora_programada}).`,
          enlace: `/empleado/labores/${ctx.id}`
        }),
        correoService.notificarLaborAsignadaEmpleado(emp, ctx)
      );
    });

    await Promise.all(tareas);
  } catch (error) {
    console.error('[NOTIFICACION][CUADRILLA_ACTUALIZADA]', error.message);
  }
}

async function notificarLaborIniciada(laborId) {
  try {
    const ctx = await Notificacion.obtenerContextoLabor(laborId);
    if (!ctx || !ctx.cliente_activo) return;

    await Promise.all([
      registrarNotificacionInterna({
        usuarioId: ctx.cliente_id,
        tipo: 'LABOR_ESTADO',
        titulo: `Servicio en proceso — Solicitud #${ctx.solicitud_id}`,
        mensaje: `La cuadrilla inició "${ctx.servicio}" en tu predio ${ctx.predio}. Puedes ver el avance en tiempo real.`,
        enlace: `/cliente/solicitudes/${ctx.solicitud_id}`
      }),
      correoService.notificarCambioLaborCliente(
        { nombre: ctx.cliente_nombre, correo: ctx.cliente_correo },
        ctx,
        'INICIADA'
      )
    ]);
  } catch (error) {
    console.error('[NOTIFICACION][LABOR_INICIADA]', error.message);
  }
}

async function notificarNovedadCampo({ laborId, empleadoNombre, comentario }) {
  try {
    const [ctx, admins] = await Promise.all([
      Notificacion.obtenerContextoLabor(laborId),
      Notificacion.listarAdminsActivos()
    ]);
    if (!ctx) return;

    const autor = empleadoNombre || 'Empleado de campo';
    const titulo = `Novedad en labor #${ctx.id}`;
    const mensaje = `${autor} reportó en ${ctx.predio} (${ctx.servicio}): ${comentario}`;

    await Promise.all([
      ...admins.map((admin) =>
        registrarNotificacionInterna({
          usuarioId: admin.id,
          tipo: 'LABOR_ESTADO',
          titulo,
          mensaje,
          enlace: `/admin/labores/${ctx.id}`
        })
      ),
      correoService.notificarNovedadAdmin(ctx, { comentario }, { nombre: autor })
    ]);
  } catch (error) {
    console.error('[NOTIFICACION][NOVEDAD_CAMPO]', error.message);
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
        registrarNotificacionInterna({
          usuarioId: ctx.cliente_id,
          tipo: 'LABOR_ESTADO',
          titulo: `Servicio finalizado — Solicitud #${ctx.solicitud_id}`,
          mensaje: `Se finalizó "${ctx.servicio}" en tu predio ${ctx.predio}. Consulta el detalle y novedades en tu portal.`,
          enlace: `/cliente/solicitudes/${ctx.solicitud_id}`
        }),
        correoService.notificarCambioLaborCliente(
          { nombre: ctx.cliente_nombre, correo: ctx.cliente_correo },
          ctx,
          'COMPLETADA'
        )
      );
    }

    admins.forEach((admin) => {
      tareas.push(
        registrarNotificacionInterna({
          usuarioId: admin.id,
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
        registrarNotificacionInterna({
          usuarioId: ctx.cliente_id,
          tipo: 'LABOR_ESTADO',
          titulo: `Labor cancelada — Solicitud #${ctx.solicitud_id}`,
          mensaje: `La programación de "${ctx.servicio}" en ${ctx.predio} fue cancelada.${motivo ? ' Motivo: ' + motivo : ''}`,
          enlace: `/cliente/solicitudes/${ctx.solicitud_id}`
        }),
        correoService.notificarCambioLaborCliente(
          { nombre: ctx.cliente_nombre, correo: ctx.cliente_correo },
          { ...ctx, motivo },
          'CANCELADA'
        )
      );
    }

    ctx.cuadrilla.forEach((emp) => {
      tareas.push(
        registrarNotificacionInterna({
          usuarioId: emp.id,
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
    if (!prospecto) return;

    const origen = prospecto.empresa_o_finca ? ` (${prospecto.empresa_o_finca})` : '';
    const servicio = prospecto.servicio_interes ? ` — Interés: ${prospecto.servicio_interes}` : '';
    const titulo = `Nuevo prospecto: ${prospecto.nombre_completo}`;
    const mensaje = `${prospecto.nombre_completo}${origen} solicitó información desde la web. Tel: ${prospecto.telefono}, Correo: ${prospecto.correo}${servicio}.`;

    await Promise.all([
      ...admins.map((admin) =>
        registrarNotificacionInterna({
          usuarioId: admin.id,
          tipo: 'SISTEMA',
          titulo,
          mensaje,
          enlace: '/admin/prospectos'
        })
      ),
      correoService.notificarNuevoProspectoAdmin(prospecto)
    ]);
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
  notificarNovedadCampo,
  notificarLaborFinalizada,
  notificarLaborCancelada,
  notificarNuevoProspecto
};
