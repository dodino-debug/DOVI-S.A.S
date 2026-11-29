const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { validationResult } = require('express-validator');
const { validarFiltrosReporte } = require('../src/validators/reporte.validator');
const {
  validarNovedadCampo,
  validarFinalizarLabor,
  validarProgramarLabor
} = require('../src/validators/labor.validator');

async function ejecutarValidadores(validadores, reqParcial) {
  const req = { query: {}, body: {}, params: {}, ...reqParcial };
  for (const validador of validadores) {
    await validador.run(req);
  }
  return validationResult(req);
}

describe('reporte.validator — Validación de filtros de reporte', () => {
  it('rechaza rangos inválidos donde desde > hasta', async () => {
    const res = await ejecutarValidadores(validarFiltrosReporte, {
      query: { desde: '2026-12-31', hasta: '2026-01-01' }
    });
    assert.equal(res.isEmpty(), false);
  });

  it('rechaza formatos de fecha, estado o IDs inválidos', async () => {
    const resFecha = await ejecutarValidadores(validarFiltrosReporte, {
      query: { desde: '31/12/2026' }
    });
    assert.equal(resFecha.isEmpty(), false);

    const resEstado = await ejecutarValidadores(validarFiltrosReporte, {
      query: { estado: 'ELIMINADA' }
    });
    assert.equal(resEstado.isEmpty(), false);

    const resCliente = await ejecutarValidadores(validarFiltrosReporte, {
      query: { cliente: 'abc' }
    });
    assert.equal(resCliente.isEmpty(), false);
  });

  it('acepta filtros vacíos y combinaciones válidas (desde <= hasta)', async () => {
    const resVacio = await ejecutarValidadores(validarFiltrosReporte, { query: {} });
    assert.equal(resVacio.isEmpty(), true);

    const resValido = await ejecutarValidadores(validarFiltrosReporte, {
      query: {
        desde: '2026-11-01',
        hasta: '2026-11-30',
        estado: 'COMPLETADA',
        cliente: '2',
        finca: '4',
        empleado: '7'
      }
    });
    assert.equal(resValido.isEmpty(), true);
  });
});

describe('labor.validator — Validación de novedades y programación', () => {
  it('rechaza novedades de campo vacías, solo espacios o menores a 3 caracteres', async () => {
    for (const invalida of ['', '   ', 'ab', ' a ']) {
      const res = await ejecutarValidadores(validarNovedadCampo, {
        body: { comentario: invalida }
      });
      assert.equal(res.isEmpty(), false, `Debe rechazar "${invalida}"`);
    }
  });

  it('acepta novedades de campo válidas y rechaza textos mayores a 255 caracteres', async () => {
    const ok = await ejecutarValidadores(validarNovedadCampo, {
      body: { comentario: 'Se completó la mitad del lote sin contratiempos.' }
    });
    assert.equal(ok.isEmpty(), true);

    const largo = await ejecutarValidadores(validarNovedadCampo, {
      body: { comentario: 'x'.repeat(256) }
    });
    assert.equal(largo.isEmpty(), false);
  });

  it('acepta nota de cierre opcional en finalizar labor y rechaza fecha pasada al programar', async () => {
    const cierreVacio = await ejecutarValidadores(validarFinalizarLabor, { body: {} });
    assert.equal(cierreVacio.isEmpty(), true);

    const fechaPasada = await ejecutarValidadores(validarProgramarLabor, {
      body: {
        solicitud: '1',
        fecha: '2020-01-01',
        hora: '07:00',
        empleados: ['2']
      }
    });
    assert.equal(fechaPasada.isEmpty(), false);
  });
});
