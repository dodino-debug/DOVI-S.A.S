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

describe('labores.service — Validación de conflicto de fechas por empleado', () => {
  it('bloquea la creación de una labor cuando un empleado ya tiene otra labor activa en esa misma fecha', async (t) => {
    t.after(() => mock.restoreAll());
    simularTransaccion();

    mock.method(Labor, 'validarFechaEnServidor', async () => true);
    mock.method(Labor, 'bloquearSolicitud', async () => ({
      id: 20,
      estado: 'APROBADA',
      fecha_esperada: '2026-12-10'
    }));
    mock.method(Labor, 'existeLaborActivaParaSolicitud', async () => false);
    mock.method(Labor, 'contarEmpleadosActivosValidos', async () => 2);
    mock.method(Labor, 'buscarConflictosEmpleadosEnFecha', async () => [
      {
        empleado_id: 5,
        empleado_nombre: 'Juan Pérez',
        fecha_programada: '2026-12-10',
        labor_id: 4,
        estado: 'PENDIENTE'
      }
    ]);
    const spyInsertar = mock.method(Labor, 'insertarLabor', async () => 99);
    const spyCuadrilla = mock.method(Labor, 'reemplazarCuadrilla', async () => {});

    await assert.rejects(
      () =>
        laboresService.programarLabor({
          solicitudId: 20,
          adminId: 1,
          fecha: '2026-12-10',
          hora: '07:00',
          observaciones: '',
          empleados: [5, 6]
        }),
      (err) =>
        err.negocio === true &&
        err.status === 409 &&
        err.message.includes('Juan Pérez') &&
        err.message.includes('2026-12-10')
    );

    assert.equal(spyInsertar.mock.callCount(), 0);
    assert.equal(spyCuadrilla.mock.callCount(), 0);
  });

  it('permite programar cuando la labor previa en esa fecha fue CANCELADA o está en otra fecha distinta', async (t) => {
    t.after(() => mock.restoreAll());

    const laboresSimuladas = [
      { labor_id: 4, empleado_id: 5, empleado_nombre: 'Juan Pérez', fecha_programada: '2026-12-10', estado: 'CANCELADA' },
      { labor_id: 7, empleado_id: 5, empleado_nombre: 'Juan Pérez', fecha_programada: '2026-12-12', estado: 'PENDIENTE' }
    ];

    const dbSimulada = {
      async query(sql, params) {
        assert.match(sql, /estado_labor\s*<>\s*'CANCELADA'/i);
        const [empleadoIds, fecha, excluirLaborId] = params;
        const rows = laboresSimuladas.filter(
          (l) =>
            empleadoIds.includes(l.empleado_id) &&
            l.fecha_programada === fecha &&
            l.estado !== 'CANCELADA' &&
            (excluirLaborId == null || l.labor_id !== excluirLaborId)
        );
        return { rows };
      }
    };

    mock.method(Labor, 'ejecutarEnTransaccion', async (trabajo) => trabajo(dbSimulada));
    mock.method(Labor, 'validarFechaEnServidor', async () => true);
    mock.method(Labor, 'bloquearSolicitud', async () => ({
      id: 21,
      estado: 'APROBADA',
      fecha_esperada: '2026-12-10'
    }));
    mock.method(Labor, 'existeLaborActivaParaSolicitud', async () => false);
    mock.method(Labor, 'contarEmpleadosActivosValidos', async () => 1);
    const spyInsertar = mock.method(Labor, 'insertarLabor', async () => 50);
    const spyCuadrilla = mock.method(Labor, 'reemplazarCuadrilla', async () => {});

    // Misma fecha que una labor CANCELADA -> permitido
    const id1 = await laboresService.programarLabor({
      solicitudId: 21,
      adminId: 1,
      fecha: '2026-12-10',
      hora: '07:00',
      observaciones: '',
      empleados: [5]
    });
    assert.equal(id1, 50);

    // Fecha distinta a la labor PENDIENTE (2026-12-15 vs 2026-12-12) -> permitido
    const id2 = await laboresService.programarLabor({
      solicitudId: 22,
      adminId: 1,
      fecha: '2026-12-15',
      hora: '08:00',
      observaciones: '',
      empleados: [5]
    });
    assert.equal(id2, 50);
    assert.equal(spyInsertar.mock.callCount(), 2);
    assert.equal(spyCuadrilla.mock.callCount(), 2);
  });

  it('excluye el propio ID al editar cuadrilla o fecha de una labor existente y bloquea choques con otras labores', async (t) => {
    t.after(() => mock.restoreAll());

    const laboresSimuladas = [
      { labor_id: 10, empleado_id: 5, empleado_nombre: 'Juan Pérez', fecha_programada: '2026-12-10', estado: 'PENDIENTE' },
      { labor_id: 11, empleado_id: 5, empleado_nombre: 'Juan Pérez', fecha_programada: '2026-12-14', estado: 'EN PROCESO' },
      { labor_id: 12, empleado_id: 8, empleado_nombre: 'Marta Ruiz', fecha_programada: '2026-12-10', estado: 'PENDIENTE' }
    ];

    const dbSimulada = {
      async query(sql, params) {
        assert.match(sql, /id_labor\s*<>\s*\$3::int/i);
        const [empleadoIds, fecha, excluirLaborId] = params;
        const rows = laboresSimuladas.filter(
          (l) =>
            empleadoIds.includes(l.empleado_id) &&
            l.fecha_programada === fecha &&
            l.estado !== 'CANCELADA' &&
            (excluirLaborId == null || l.labor_id !== excluirLaborId)
        );
        return { rows };
      }
    };

    mock.method(Labor, 'ejecutarEnTransaccion', async (trabajo) => trabajo(dbSimulada));
    mock.method(Labor, 'validarFechaEnServidor', async () => true);
    mock.method(Labor, 'bloquearLabor', async () => ({
      id: 10,
      solicitud_id: 3,
      estado: 'PENDIENTE',
      fecha_programada: '2026-12-10'
    }));
    mock.method(Labor, 'contarEmpleadosActivosValidos', async (_, ids) => ids.length);
    mock.method(Labor, 'listarIdsCuadrillaEnTx', async () => [5]);
    const spyReemplazar = mock.method(Labor, 'reemplazarCuadrilla', async () => {});
    const spyActualizarProg = mock.method(Labor, 'actualizarProgramacion', async () => {});

    // Editar cuadrilla de labor 10 manteniendo a empleado 5 en su propia fecha -> NO choca consigo misma
    const resPropia = await laboresService.actualizarCuadrilla({ laborId: 10, empleados: [5] });
    assert.equal(resPropia.id, 10);
    assert.equal(spyReemplazar.mock.callCount(), 1);

    // Editar cuadrilla de labor 10 intentando agregar a empleado 8 (ocupado en labor 12 el 2026-12-10) -> BLOQUEA
    await assert.rejects(
      () => laboresService.actualizarCuadrilla({ laborId: 10, empleados: [5, 8] }),
      (err) =>
        err.negocio === true &&
        err.status === 409 &&
        err.message.includes('Marta Ruiz') &&
        err.message.includes('2026-12-10')
    );
    assert.equal(spyReemplazar.mock.callCount(), 1);

    // Editar programación de labor 10 manteniendo 2026-12-10 (solo cambia hora) -> NO choca consigo misma
    const resMismaFecha = await laboresService.actualizarProgramacion({
      laborId: 10,
      fecha: '2026-12-10',
      hora: '09:00',
      observaciones: 'Cambio de hora'
    });
    assert.equal(resMismaFecha.id, 10);
    assert.equal(spyActualizarProg.mock.callCount(), 1);

    // Mover labor 10 al 2026-12-14 donde empleado 5 ya tiene labor 11 EN PROCESO -> BLOQUEA
    await assert.rejects(
      () =>
        laboresService.actualizarProgramacion({
          laborId: 10,
          fecha: '2026-12-14',
          hora: '08:00',
          observaciones: ''
        }),
      (err) =>
        err.negocio === true &&
        err.status === 409 &&
        err.message.includes('Juan Pérez') &&
        err.message.includes('2026-12-14')
    );
    assert.equal(spyActualizarProg.mock.callCount(), 1);
  });
});
