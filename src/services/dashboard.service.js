const Dashboard = require('../models/dashboard.model');
const { ESTADO_LABOR } = require('../config/estados');

const ORDEN_ESTADOS = [
  { clave: 'PENDIENTE', clase: 'pendiente' },
  { clave: 'EN PROCESO', clase: 'proceso' },
  { clave: 'COMPLETADA', clase: 'ok' },
  { clave: 'CANCELADA', clase: 'peligro' }
];

function calcularDistribucionEstados(filas) {
  const mapa = new Map(filas.map((f) => [f.estado, Number(f.total)]));
  const totalLabores = ORDEN_ESTADOS.reduce((acc, item) => acc + (mapa.get(item.clave) || 0), 0);

  return {
    totalLabores,
    items: ORDEN_ESTADOS.map((item) => {
      const cantidad = mapa.get(item.clave) || 0;
      const porcentaje = totalLabores > 0 ? Math.round((cantidad / totalLabores) * 100) : 0;
      return {
        estado: item.clave,
        etiqueta: ESTADO_LABOR[item.clave] || item.clave,
        clase: item.clase,
        cantidad,
        porcentaje
      };
    })
  };
}

function calcularServiciosTop(filas) {
  const maximo = filas.reduce((max, f) => Math.max(max, Number(f.total)), 0);
  return filas.map((f) => ({
    nombre: f.nombre,
    total: Number(f.total),
    porcentaje: maximo > 0 ? Math.round((Number(f.total) / maximo) * 100) : 0
  }));
}

async function obtenerResumenOperativo() {
  const { resumen: r, estados, serviciosTop, solicitudes, novedades } =
    await Dashboard.obtenerDatosConsolidados();

  const distribucion = calcularDistribucionEstados(estados);

  return {
    pendientes: r.pendientes,
    laboresActivas: r.labores_activas,
    laboresHoy: r.labores_hoy,
    completadasMes: r.completadas_mes,
    hectareasTrabajadas: Number(r.hectareas_trabajadas || 0),
    empleadosEnCampo: r.empleados_en_campo,
    totalLabores: distribucion.totalLabores,
    distribucionEstados: distribucion.items,
    serviciosTop: calcularServiciosTop(serviciosTop),
    solicitudes: solicitudes.map((s) => ({
      id: s.id,
      cliente: s.cliente,
      predio: s.predio,
      labor: s.labor,
      fechaDeseada: s.fecha_deseada
    })),
    novedades: novedades.map((n) => ({
      id: n.id,
      laborId: n.labor_id,
      autor: n.autor,
      predio: n.predio,
      servicio: n.servicio,
      estadoLabor: ESTADO_LABOR[n.estado_labor] || n.estado_labor,
      comentario: n.comentario,
      registrada: n.registrada
    }))
  };
}

module.exports = {
  obtenerResumenOperativo,
  calcularDistribucionEstados,
  calcularServiciosTop
};
