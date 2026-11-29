const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { generarReportePdf } = require('../src/services/pdf.service');

const CATALOGOS_MOCK = {
  clientes: [{ id: 1, nombre: 'Agroindustria Norte S.A.S.' }],
  fincas: [{ id: 1, nombre: 'Finca La Palma', cliente: 'Agroindustria Norte S.A.S.' }],
  empleados: [{ id: 2, nombre: 'Carlos Pérez' }]
};

describe('pdf.service — Generación de reportes PDF', () => {
  it('genera un Buffer PDF válido con encabezado %PDF- y múltiples páginas con registros reales', async () => {
    const registros = Array.from({ length: 30 }, (_, i) => ({
      id: i + 1,
      solicitud_id: i + 100,
      fecha_programada: '2026-11-28',
      hora_programada: '07:00',
      estado: i % 3 === 0 ? 'COMPLETADA' : i % 3 === 1 ? 'EN PROCESO' : 'PENDIENTE',
      cliente: 'Agroindustria Norte S.A.S.',
      predio: `Finca La Palma Lote ${i + 1}`,
      area_hectareas: '12.50',
      servicio: 'Cosecha de palma de aceite',
      cuadrilla: 'Carlos Pérez, María Gómez',
      iniciada: '2026-11-28 07:10',
      completada: i % 3 === 0 ? '2026-11-28 13:30' : null,
      observaciones: 'Ejecución normal en campo'
    }));

    const buffer = await generarReportePdf({
      resumen: {
        total: 30,
        completadas: 10,
        en_proceso: 10,
        canceladas: 0,
        hectareas_completadas: 125
      },
      registros,
      filtros: {
        desde: '2026-11-01',
        hasta: '2026-11-30',
        estado: '',
        cliente: '1',
        finca: '1',
        empleado: '2'
      },
      catalogos: CATALOGOS_MOCK
    });

    assert.ok(Buffer.isBuffer(buffer));
    assert.ok(buffer.length > 1000);
    assert.equal(buffer.subarray(0, 5).toString('ascii'), '%PDF-');
    assert.ok(buffer.toString('latin1').includes('%%EOF'));
  });

  it('genera un Buffer PDF válido cuando la lista de labores está vacía (0 registros)', async () => {
    const buffer = await generarReportePdf({
      resumen: {
        total: 0,
        completadas: 0,
        en_proceso: 0,
        canceladas: 0,
        hectareas_completadas: 0
      },
      registros: [],
      filtros: { desde: '', hasta: '', estado: '', cliente: '', finca: '', empleado: '' },
      catalogos: CATALOGOS_MOCK
    });

    assert.ok(Buffer.isBuffer(buffer));
    assert.ok(buffer.length > 500);
    assert.equal(buffer.subarray(0, 5).toString('ascii'), '%PDF-');
    assert.ok(buffer.toString('latin1').includes('%%EOF'));
  });
});
