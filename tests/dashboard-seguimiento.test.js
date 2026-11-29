const { describe, it, mock } = require('node:test');
const assert = require('node:assert/strict');
const {
  calcularDistribucionEstados,
  calcularServiciosTop
} = require('../src/services/dashboard.service');
const Solicitud = require('../src/models/solicitud.model');
const Labor = require('../src/models/labor.model');
const { obtenerSeguimientoCliente } = require('../src/services/seguimiento.service');

describe('dashboard.service — Cálculo de porcentajes y casos borde', () => {
  it('maneja 0 labores sin producir NaN y mantiene los 4 estados ordenados', () => {
    const res = calcularDistribucionEstados([]);
    assert.equal(res.totalLabores, 0);
    assert.equal(res.items.length, 4);
    for (const item of res.items) {
      assert.equal(item.cantidad, 0);
      assert.equal(item.porcentaje, 0);
      assert.equal(Number.isNaN(item.porcentaje), false);
    }
  });

  it('calcula porcentajes correctos de distribución de estados y top servicios', () => {
    const dist = calcularDistribucionEstados([
      { estado: 'PENDIENTE', total: 2 },
      { estado: 'EN PROCESO', total: 1 },
      { estado: 'COMPLETADA', total: 5 },
      { estado: 'CANCELADA', total: 2 }
    ]);

    assert.equal(dist.totalLabores, 10);
    assert.equal(dist.items.find((i) => i.estado === 'PENDIENTE').porcentaje, 20);
    assert.equal(dist.items.find((i) => i.estado === 'EN PROCESO').porcentaje, 10);
    assert.equal(dist.items.find((i) => i.estado === 'COMPLETADA').porcentaje, 50);
    assert.equal(dist.items.find((i) => i.estado === 'CANCELADA').porcentaje, 20);

    const top = calcularServiciosTop([
      { nombre: 'Cosecha', total: 8 },
      { nombre: 'Siembra', total: 4 }
    ]);
    assert.equal(top[0].porcentaje, 100);
    assert.equal(top[1].porcentaje, 50);
    assert.deepEqual(calcularServiciosTop([]), []);
  });
});

describe('seguimiento.service — Línea de tiempo y prevención IDOR', () => {
  it('devuelve null si la solicitud no pertenece al cliente autenticado', async (t) => {
    t.after(() => mock.restoreAll());
    mock.method(Solicitud, 'buscarDetallePorCliente', async () => null);

    const resultado = await obtenerSeguimientoCliente(999, 1);
    assert.equal(resultado, null);
  });

  it('construye línea de tiempo corta de 2 pasos cuando la solicitud fue RECHAZADA', async (t) => {
    t.after(() => mock.restoreAll());
    mock.method(Solicitud, 'buscarDetallePorCliente', async () => ({
      id: 20,
      estado: 'RECHAZADA',
      fecha_deseada: '2026-12-01',
      creada: '2026-11-28 08:00',
      nota_admin: 'Sin disponibilidad en la fecha'
    }));
    mock.method(Solicitud, 'listarHistorial', async () => [
      {
        accion: 'RECHAZADA',
        fecha_anterior: '2026-12-01',
        fecha_nueva: '2026-12-01',
        registrada: '2026-11-28 09:00'
      }
    ]);
    mock.method(Labor, 'buscarPorSolicitud', async () => []);

    const datos = await obtenerSeguimientoCliente(20, 3);
    assert.equal(datos.pasos.length, 2);
    assert.equal(datos.pasos[0].estado, 'completado');
    assert.equal(datos.pasos[1].estado, 'rechazado');
    assert.ok(datos.pasos[1].detalle.includes('Sin disponibilidad'));
  });

  it('construye línea de tiempo completa de 5 pasos cuando la labor está EN PROCESO', async (t) => {
    t.after(() => mock.restoreAll());
    mock.method(Solicitud, 'buscarDetallePorCliente', async () => ({
      id: 21,
      estado: 'APROBADA',
      fecha_deseada: '2026-12-02',
      creada: '2026-11-28 08:00',
      nota_admin: null
    }));
    mock.method(Solicitud, 'listarHistorial', async () => [
      {
        accion: 'APROBADA',
        fecha_anterior: '2026-12-02',
        fecha_nueva: '2026-12-02',
        registrada: '2026-11-28 08:30'
      }
    ]);
    mock.method(Labor, 'buscarPorSolicitud', async () => [
      {
        id: 50,
        estado: 'EN PROCESO',
        fecha_programada: '2026-12-02',
        hora_programada: '07:00',
        creada: '2026-11-28 08:35',
        iniciada: '2026-12-02 07:05',
        completada: null,
        total_empleados: 2,
        cuadrilla: 'Ana, Carlos'
      }
    ]);
    mock.method(Labor, 'listarNovedades', async () => [
      { id: 1, autor: 'Carlos', comentario: 'Avance 40%', registrada: '2026-12-02 09:00' }
    ]);

    const datos = await obtenerSeguimientoCliente(21, 3);
    assert.equal(datos.pasos.length, 5);
    assert.deepEqual(
      datos.pasos.map((p) => p.estado),
      ['completado', 'completado', 'completado', 'actual', 'pendiente']
    );
    assert.equal(datos.novedades.length, 1);
  });
});
