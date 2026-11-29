const Labor = require('../models/labor.model');

const ESTADOS_SOLICITUD_PROGRAMABLES = ['PENDIENTE', 'APROBADA'];
const ESTADOS_LABOR_EDITAR_CUADRILLA = ['PENDIENTE', 'EN PROCESO'];
const ESTADOS_LABOR_CANCELABLES = ['PENDIENTE', 'EN PROCESO'];

function errorNegocio(mensaje, status = 400) {
  const error = new Error(mensaje);
  error.negocio = true;
  error.status = status;
  return error;
}

function deduplicarIds(empleadoIds) {
  return [...new Set(empleadoIds.map(Number).filter((id) => Number.isInteger(id) && id > 0))];
}

async function verificarCuadrillaActiva(db, empleadoIds) {
  const unicos = deduplicarIds(empleadoIds);
  if (unicos.length === 0) {
    throw errorNegocio('Debes asignar al menos un empleado activo a la labor.');
  }

  const totalValidos = await Labor.contarEmpleadosActivosValidos(db, unicos);
  if (totalValidos !== unicos.length) {
    throw errorNegocio(
      'Uno o más usuarios seleccionados no existen, no tienen rol Empleado o están inhabilitados.'
    );
  }

  return unicos;
}

async function verificarDisponibilidadEmpleados(db, { empleadoIds, fecha, excluirLaborId = null }) {
  const unicos = deduplicarIds(empleadoIds);
  if (unicos.length === 0 || !fecha) return;

  const conflictos = await Labor.buscarConflictosEmpleadosEnFecha(db, {
    empleadoIds: unicos,
    fecha,
    excluirLaborId
  });

  if (!conflictos || conflictos.length === 0) return;

  const nombresUnicos = [...new Set(conflictos.map((c) => c.empleado_nombre).filter(Boolean))];
  const fechaConflicto = conflictos[0].fecha_programada || fecha;
  const mensaje =
    nombresUnicos.length === 1
      ? `El empleado ${nombresUnicos[0]} ya tiene otra labor programada para el ${fechaConflicto}.`
      : `Los empleados ${nombresUnicos.join(', ')} ya tienen otra labor programada para el ${fechaConflicto}.`;

  throw errorNegocio(mensaje, 409);
}

async function programarLabor({ solicitudId, adminId, fecha, hora, observaciones, empleados }) {
  return Labor.ejecutarEnTransaccion(async (db) => {
    const fechaVigente = await Labor.validarFechaEnServidor(db, fecha);
    if (!fechaVigente) {
      throw errorNegocio('La fecha programada no puede estar en el pasado.');
    }

    const solicitud = await Labor.bloquearSolicitud(db, solicitudId);
    if (!solicitud) {
      throw errorNegocio('La solicitud seleccionada no existe.', 404);
    }

    if (!ESTADOS_SOLICITUD_PROGRAMABLES.includes(solicitud.estado)) {
      throw errorNegocio(
        'Solo se pueden programar labores para solicitudes en estado Pendiente o Aprobada.',
        409
      );
    }

    const yaProgramada = await Labor.existeLaborActivaParaSolicitud(db, solicitudId);
    if (yaProgramada) {
      throw errorNegocio('Esta solicitud ya tiene una labor activa o completada.', 409);
    }

    const empleadosUnicos = await verificarCuadrillaActiva(db, empleados);
    await verificarDisponibilidadEmpleados(db, {
      empleadoIds: empleadosUnicos,
      fecha,
      excluirLaborId: null
    });

    if (solicitud.estado === 'PENDIENTE') {
      const accion = fecha === solicitud.fecha_esperada ? 'APROBADA' : 'REAGENDADA';
      await Labor.registrarHistorialAprobacion(db, {
        solicitudId,
        adminId,
        accion,
        fechaAnterior: solicitud.fecha_esperada,
        fechaNueva: fecha
      });
    }

    const laborId = await Labor.insertarLabor(db, {
      solicitudId,
      fecha,
      hora,
      observaciones
    });

    await Labor.reemplazarCuadrilla(db, laborId, empleadosUnicos);

    return laborId;
  });
}

async function actualizarProgramacion({ laborId, fecha, hora, observaciones }) {
  return Labor.ejecutarEnTransaccion(async (db) => {
    const fechaVigente = await Labor.validarFechaEnServidor(db, fecha);
    if (!fechaVigente) {
      throw errorNegocio('La fecha programada no puede estar en el pasado.');
    }

    const labor = await Labor.bloquearLabor(db, laborId);
    if (!labor) return null;

    if (labor.estado !== 'PENDIENTE') {
      throw errorNegocio(
        'Solo se puede modificar la fecha y hora de labores en estado Pendiente.',
        409
      );
    }

    const empleadosActuales = await Labor.listarIdsCuadrillaEnTx(db, laborId);
    await verificarDisponibilidadEmpleados(db, {
      empleadoIds: empleadosActuales,
      fecha,
      excluirLaborId: laborId
    });

    await Labor.actualizarProgramacion(db, { laborId, fecha, hora, observaciones });
    return labor;
  });
}

async function actualizarCuadrilla({ laborId, empleados }) {
  return Labor.ejecutarEnTransaccion(async (db) => {
    const labor = await Labor.bloquearLabor(db, laborId);
    if (!labor) return null;

    if (!ESTADOS_LABOR_EDITAR_CUADRILLA.includes(labor.estado)) {
      throw errorNegocio(
        'No se puede modificar la cuadrilla de una labor completada o cancelada.',
        409
      );
    }

    const empleadosUnicos = await verificarCuadrillaActiva(db, empleados);
    await verificarDisponibilidadEmpleados(db, {
      empleadoIds: empleadosUnicos,
      fecha: labor.fecha_programada,
      excluirLaborId: laborId
    });
    await Labor.reemplazarCuadrilla(db, laborId, empleadosUnicos);
    return labor;
  });
}

async function cancelarLabor({ laborId, motivo }) {
  return Labor.ejecutarEnTransaccion(async (db) => {
    const labor = await Labor.bloquearLabor(db, laborId);
    if (!labor) return null;

    if (!ESTADOS_LABOR_CANCELABLES.includes(labor.estado)) {
      throw errorNegocio(
        'Solo se pueden cancelar labores en estado Pendiente o En proceso.',
        409
      );
    }

    await Labor.cancelarLabor(db, { laborId, motivo });
    return labor;
  });
}

async function iniciarLaborEmpleado({ laborId, empleadoId }) {
  return Labor.ejecutarEnTransaccion(async (db) => {
    const labor = await Labor.bloquearLaborDeEmpleado(db, laborId, empleadoId);
    if (!labor) return null;

    if (labor.estado !== 'PENDIENTE') {
      throw errorNegocio(
        'Solo se puede iniciar una labor que se encuentre en estado Pendiente.',
        409
      );
    }

    await Labor.iniciarLaborEnCampo(db, laborId);
    return labor;
  });
}

async function registrarNovedadEmpleado({ laborId, empleadoId, comentario }) {
  return Labor.ejecutarEnTransaccion(async (db) => {
    const labor = await Labor.bloquearLaborDeEmpleado(db, laborId, empleadoId);
    if (!labor) return null;

    if (labor.estado !== 'EN PROCESO') {
      throw errorNegocio(
        'Solo se pueden registrar novedades de campo mientras la labor esté En proceso.',
        409
      );
    }

    await Labor.insertarNovedad(db, { laborId, empleadoId, comentario });
    return labor;
  });
}

async function finalizarLaborEmpleado({ laborId, empleadoId, comentario }) {
  return Labor.ejecutarEnTransaccion(async (db) => {
    const labor = await Labor.bloquearLaborDeEmpleado(db, laborId, empleadoId);
    if (!labor) return null;

    if (labor.estado !== 'EN PROCESO') {
      throw errorNegocio(
        labor.estado === 'PENDIENTE'
          ? 'Debes iniciar la labor antes de poder finalizarla.'
          : 'Esta labor ya está finalizada o cancelada y no puede modificarse.',
        409
      );
    }

    await Labor.finalizarLaborEnCampo(db, laborId);
    if (comentario) {
      await Labor.insertarNovedad(db, { laborId, empleadoId, comentario });
    }
    return labor;
  });
}

module.exports = {
  programarLabor,
  actualizarProgramacion,
  actualizarCuadrilla,
  cancelarLabor,
  iniciarLaborEmpleado,
  registrarNovedadEmpleado,
  finalizarLaborEmpleado
};
