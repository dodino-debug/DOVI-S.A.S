const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { sanitizarCeldaCsv, generarCsvSeguro } = require('../src/services/reportes.service');

describe('reportes.service — CSV Injection y formato', () => {
  it('prefija con apóstrofe celdas peligrosas (=, +, -, @, \\t, \\r) para evitar CSV Injection', () => {
    assert.equal(sanitizarCeldaCsv('=CMD|\' /C calc\'!A0'), "'=CMD|' /C calc'!A0");
    assert.equal(sanitizarCeldaCsv('+1+1'), "'+1+1");
    assert.equal(sanitizarCeldaCsv('-2+3'), "'-2+3");
    assert.equal(sanitizarCeldaCsv('@SUM(1;2)'), "\"'@SUM(1;2)\"");
    assert.equal(sanitizarCeldaCsv('\tcmd'), "'\tcmd");
    assert.equal(sanitizarCeldaCsv('\rformula'), "\"'\nformula\"");
    assert.equal(sanitizarCeldaCsv('  =HYPERLINK("http://malo")'), "\"'  =HYPERLINK(\"\"http://malo\"\")\"");
  });

  it('escapa comillas dobles, punto y coma y saltos de línea correctamente', () => {
    assert.equal(sanitizarCeldaCsv(null), '');
    assert.equal(sanitizarCeldaCsv(undefined), '');
    assert.equal(sanitizarCeldaCsv('Finca La Palma'), 'Finca La Palma');
    assert.equal(sanitizarCeldaCsv('Lote "Norte"; sector 2'), '"Lote ""Norte""; sector 2"');
    assert.equal(sanitizarCeldaCsv('Linea 1\nLinea 2'), '"Linea 1\nLinea 2"');
  });

  it('genera CSV con BOM UTF-8, delimitador punto y coma (;) y celdas sanitizadas', () => {
    const csv = generarCsvSeguro([
      {
        id: 10,
        solicitud_id: 25,
        fecha_programada: '2026-11-28',
        hora_programada: '07:00',
        estado: 'COMPLETADA',
        cliente: '=MALICIOSO',
        predio: 'Finca "El Sol"; Lote 1',
        ubicacion: 'Vereda Centro',
        area_hectareas: '14.50',
        servicio: 'Cosecha de palma',
        cuadrilla: 'Ana, Luis',
        iniciada: '2026-11-28 07:05',
        completada: '2026-11-28 11:30',
        observaciones: '+revisar drenaje',
        total_novedades: 2
      }
    ]);

    assert.ok(csv.startsWith('\uFEFF'), 'Debe iniciar con UTF-8 BOM');

    const sinBom = csv.slice(1).trimEnd();
    const lineas = sinBom.split('\r\n');
    assert.equal(lineas.length, 2);
    assert.ok(lineas[0].includes('ID Labor;ID Solicitud;Fecha Programada;Hora;Estado'));
    assert.ok(lineas[1].includes(";'=MALICIOSO;"));
    assert.ok(lineas[1].includes('"Finca ""El Sol""; Lote 1"'));
    assert.ok(lineas[1].includes(";'+revisar drenaje;"));
  });

  it('genera encabezados válidos cuando no hay registros', () => {
    const csv = generarCsvSeguro([]);
    assert.ok(csv.startsWith('\uFEFF'));
    const lineas = csv.slice(1).trimEnd().split('\r\n');
    assert.equal(lineas.length, 1);
    assert.equal(lineas[0].split(';').length, 15);
  });
});
