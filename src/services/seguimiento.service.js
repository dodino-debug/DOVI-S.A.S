const Solicitud = require('../models/solicitud.model');
const Labor = require('../models/labor.model');

const ETIQUETA_LABOR_CLIENTE = {
  PENDIENTE: 'Programada',
  'EN PROCESO': 'En proceso',
  COMPLETADA: 'Finalizada',
  CANCELADA: 'Cancelada'
};

function construirLineaTiempo(solicitud, historial, laborActual) {
  const aprobada = solicitud.estado === 'APROBADA' || solicitud.estado === 'REAGENDADA';
  const rechazada = solicitud.estado === 'RECHAZADA';
  const decision = historial[0] || null;

  const pasos = [
    {
      clave: 'creada',
      titulo: 'Solicitud registrada',
      estado: 'completado',
      fecha: solicitud.creada,
      detalle: `Fecha solicitada: ${solicitud.fecha_deseada}`
    },
    {
      clave: 'revision',
      titulo: rechazada
        ? 'Solicitud rechazada'
        : decision && decision.accion === 'REAGENDADA'
          ? 'Reagendada y aprobada'
          : aprobada
            ? 'Solicitud aprobada'
            : 'En revisión administrativa',
      estado: rechazada ? 'rechazado' : aprobada ? 'completado' : 'actual',
      fecha: decision ? decision.registrada : null,
      detalle: rechazada
        ? solicitud.nota_admin || 'Rechazada por administración.'
        : decision && decision.accion === 'REAGENDADA'
          ? `Fecha ajustada: ${decision.fecha_anterior} → ${decision.fecha_nueva}`
          : aprobada
            ? `Aprobada para el ${solicitud.fecha_deseada}`
            : 'Pendiente de revisión por DOVI S.A.S.'
    }
  ];

  if (rechazada) return pasos;

  const hayLaborActiva = Boolean(laborActual && laborActual.estado !== 'CANCELADA');
  const enProceso = hayLaborActiva && laborActual.estado === 'EN PROCESO';
  const completada = hayLaborActiva && laborActual.estado === 'COMPLETADA';

  pasos.push(
    {
      clave: 'programada',
      titulo: 'Labor programada',
      estado: hayLaborActiva ? 'completado' : aprobada ? 'actual' : 'pendiente',
      fecha: hayLaborActiva ? laborActual.creada : null,
      detalle: hayLaborActiva
        ? `Programada para ${laborActual.fecha_programada} a las ${laborActual.hora_programada}`
        : aprobada
          ? 'Esperando asignación de horario y cuadrilla'
          : 'Se programará tras aprobar la solicitud'
    },
    {
      clave: 'en_proceso',
      titulo: 'Ejecución en campo',
      estado: completada ? 'completado' : enProceso ? 'actual' : 'pendiente',
      fecha: hayLaborActiva ? laborActual.iniciada : null,
      detalle: completada || enProceso
        ? `Cuadrilla en campo (${laborActual.total_empleados} ${laborActual.total_empleados === 1 ? 'persona' : 'personas'})`
        : 'Pendiente de inicio por la cuadrilla'
    },
    {
      clave: 'finalizada',
      titulo: 'Servicio finalizado',
      estado: completada ? 'completado' : 'pendiente',
      fecha: hayLaborActiva ? laborActual.completada : null,
      detalle: completada
        ? 'Labor completada y cerrada en campo'
        : 'Se actualizará al finalizar la ejecución'
    }
  );

  return pasos;
}

async function obtenerSeguimientoCliente(solicitudId, clienteId) {
  const solicitud = await Solicitud.buscarDetallePorCliente(solicitudId, clienteId);
  if (!solicitud) return null;

  const [historial, labores] = await Promise.all([
    Solicitud.listarHistorial(solicitud.id),
    Labor.buscarPorSolicitud(solicitud.id)
  ]);

  const laborActual = labores.find((l) => l.estado !== 'CANCELADA') || labores[0] || null;
  const novedades = laborActual ? await Labor.listarNovedades(laborActual.id) : [];
  const pasos = construirLineaTiempo(solicitud, historial, laborActual);

  return {
    solicitud,
    historial,
    laborActual,
    labores,
    novedades,
    pasos,
    etiquetaLabor: ETIQUETA_LABOR_CLIENTE
  };
}

module.exports = { obtenerSeguimientoCliente, ETIQUETA_LABOR_CLIENTE };
