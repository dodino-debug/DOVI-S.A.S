const { describe, it, mock } = require('node:test');
const assert = require('node:assert/strict');
const Labor = require('../src/models/labor.model');
const laboresService = require('../src/services/labores.service');

function simularTransaccion() {
  mock.method(Labor, 'ejecutarEnTransaccion', async (trabajo) => trabajo({}));
}

describe('labores.service — Transiciones de estado en campo y seguridad', () => {
  it('permite flujo válido PENDIENTE -> EN PROCESO -> novedad -> COMPLETADA', async (t) => {
    t.after(() => mock.restoreAll());
    simularTransaccion();

    let estadoActual = 'PENDIENTE';
    mock.method(Labor, 'bloquearLaborDeEmpleado', async () => ({ id: 10, estado: estadoActual }));
    const spyIniciar = mock.method(Labor, 'iniciarLaborEnCampo', async () => {
      estadoActual = 'EN PROCESO';
    });
    const spyNovedad = mock.method(Labor, 'insertarNovedad', async () => {});
    const spyFinalizar = mock.method(Labor, 'finalizarLaborEnCampo', async () => {
      estadoActual = 'COMPLETADA';
    });

    const resInicio = await laboresService.iniciarLaborEmpleado({ laborId: 10, empleadoId: 5 });
    assert.equal(resInicio.id, 10);
    assert.equal(spyIniciar.mock.callCount(), 1);
    assert.equal(estadoActual, 'EN PROCESO');

    const resNovedad = await laboresService.registrarNovedadEmpleado({
      laborId: 10,
      empleadoId: 5,
      comentario: 'Avance del 50% en lote norte'
    });
    assert.equal(resNovedad.id, 10);
    assert.equal(spyNovedad.mock.callCount(), 1);

    const resFin = await laboresService.finalizarLaborEmpleado({
      laborId: 10,
      empleadoId: 5,
      comentario: 'Cierre sin novedades'
    });
    assert.equal(resFin.id, 10);
    assert.equal(spyFinalizar.mock.callCount(), 1);
    assert.equal(spyNovedad.mock.callCount(), 2);
    assert.equal(estadoActual, 'COMPLETADA');
  });

  it('rechaza saltar directamente de PENDIENTE a COMPLETADA sin iniciar', async (t) => {
    t.after(() => mock.restoreAll());
    simularTransaccion();

    mock.method(Labor, 'bloquearLaborDeEmpleado', async () => ({ id: 10, estado: 'PENDIENTE' }));
    const spyFinalizar = mock.method(Labor, 'finalizarLaborEnCampo', async () => {});

    await assert.rejects(
      () => laboresService.finalizarLaborEmpleado({ laborId: 10, empleadoId: 5, comentario: '' }),
      (err) => err.negocio === true && err.status === 409 && /iniciar la labor/i.test(err.message)
    );
    assert.equal(spyFinalizar.mock.callCount(), 0);
  });

  it('rechaza reabrir, reportar novedades o finalizar labores COMPLETADA o CANCELADA', async (t) => {
    t.after(() => mock.restoreAll());
    simularTransaccion();

    for (const estadoCerrado of ['COMPLETADA', 'CANCELADA']) {
      mock.method(Labor, 'bloquearLaborDeEmpleado', async () => ({ id: 11, estado: estadoCerrado }));

      await assert.rejects(
        () => laboresService.iniciarLaborEmpleado({ laborId: 11, empleadoId: 5 }),
        (err) => err.negocio === true && err.status === 409
      );

      await assert.rejects(
        () =>
          laboresService.registrarNovedadEmpleado({
            laborId: 11,
            empleadoId: 5,
            comentario: 'Intento tardío'
          }),
        (err) => err.negocio === true && err.status === 409
      );

      await assert.rejects(
        () => laboresService.finalizarLaborEmpleado({ laborId: 11, empleadoId: 5, comentario: '' }),
        (err) => err.negocio === true && err.status === 409
      );
    }
  });

  it('devuelve null (anti-IDOR) cuando el empleado no pertenece a la cuadrilla', async (t) => {
    t.after(() => mock.restoreAll());
    simularTransaccion();

    mock.method(Labor, 'bloquearLaborDeEmpleado', async () => null);

    assert.equal(await laboresService.iniciarLaborEmpleado({ laborId: 99, empleadoId: 7 }), null);
    assert.equal(
      await laboresService.registrarNovedadEmpleado({ laborId: 99, empleadoId: 7, comentario: 'Hola' }),
      null
    );
    assert.equal(
      await laboresService.finalizarLaborEmpleado({ laborId: 99, empleadoId: 7, comentario: '' }),
      null
    );
  });

  it('impide cancelar labores ya completadas desde administración', async (t) => {
    t.after(() => mock.restoreAll());
    simularTransaccion();

    mock.method(Labor, 'bloquearLabor', async () => ({ id: 12, solicitud_id: 3, estado: 'COMPLETADA' }));

    await assert.rejects(
      () => laboresService.cancelarLabor({ laborId: 12, motivo: 'Intento inválido' }),
      (err) => err.negocio === true && err.status === 409
    );
  });
});
