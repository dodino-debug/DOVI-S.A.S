const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const { ESTADO_LABOR } = require('../config/estados');

const COLORES = {
  primario: '#224a38',
  acento: '#2d5a27',
  cabeceraTabla: '#e3efe5',
  zebra: '#f6faf7',
  borde: '#cfe0d2',
  texto: '#263029',
  secundario: '#5b6860',
  blanco: '#ffffff',
  ok: '#1f6b3a',
  proceso: '#1d4ed8',
  peligro: '#9b2c1c',
  aviso: '#9a510c'
};

const RUTA_LOGO = path.join(__dirname, '..', '..', 'public', 'img', 'icon-192.png');

const COLUMNAS = [
  { clave: 'id', titulo: 'Labor', ancho: 44, alinear: 'left' },
  { clave: 'fecha', titulo: 'Fecha / Hora', ancho: 74, alinear: 'left' },
  { clave: 'estado', titulo: 'Estado', ancho: 68, alinear: 'left' },
  { clave: 'cliente', titulo: 'Cliente', ancho: 96, alinear: 'left' },
  { clave: 'predio', titulo: 'Predio (ha)', ancho: 96, alinear: 'left' },
  { clave: 'servicio', titulo: 'Servicio', ancho: 90, alinear: 'left' },
  { clave: 'cuadrilla', titulo: 'Cuadrilla', ancho: 102, alinear: 'left' },
  { clave: 'tiempos', titulo: 'Inicio / Fin', ancho: 78, alinear: 'left' },
  { clave: 'obs', titulo: 'Observaciones', ancho: 64, alinear: 'left' }
];

function formatearFechaHoraBogota(fecha = new Date()) {
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(fecha);
}

function formatearHectareas(valor) {
  return Number(valor || 0).toLocaleString('es-CO', { maximumFractionDigits: 2 });
}

function describirFiltros(filtros, catalogos) {
  const partes = [];

  if (filtros.desde && filtros.hasta) {
    partes.push(`Rango: ${filtros.desde} a ${filtros.hasta}`);
  } else if (filtros.desde) {
    partes.push(`Desde: ${filtros.desde}`);
  } else if (filtros.hasta) {
    partes.push(`Hasta: ${filtros.hasta}`);
  } else {
    partes.push('Rango: Todas las fechas');
  }

  if (filtros.estado) {
    partes.push(`Estado: ${ESTADO_LABOR[filtros.estado] || filtros.estado}`);
  }
  if (filtros.cliente) {
    const cli = catalogos.clientes.find((c) => String(c.id) === String(filtros.cliente));
    partes.push(`Cliente: ${cli ? cli.nombre : '#' + filtros.cliente}`);
  }
  if (filtros.finca) {
    const fin = catalogos.fincas.find((f) => String(f.id) === String(filtros.finca));
    partes.push(`Finca: ${fin ? fin.nombre : '#' + filtros.finca}`);
  }
  if (filtros.empleado) {
    const emp = catalogos.empleados.find((e) => String(e.id) === String(filtros.empleado));
    partes.push(`Empleado: ${emp ? emp.nombre : '#' + filtros.empleado}`);
  }

  return partes.join('  |  ');
}

function colorEstado(estado) {
  if (estado === 'COMPLETADA') return COLORES.ok;
  if (estado === 'EN PROCESO') return COLORES.proceso;
  if (estado === 'CANCELADA') return COLORES.peligro;
  return COLORES.aviso;
}

function dibujarEncabezado(doc, fechaGeneracion, compacto) {
  const x = doc.page.margins.left;
  const ancho = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const alto = compacto ? 40 : 62;
  const y = doc.page.margins.top;

  doc.save();
  doc.roundedRect(x, y, ancho, alto, 6).fill(COLORES.primario);

  let textoX = x + 16;
  if (!compacto && fs.existsSync(RUTA_LOGO)) {
    try {
      doc.image(RUTA_LOGO, x + 14, y + 11, { width: 40, height: 40 });
      textoX = x + 64;
    } catch {
      // Si el logo falla al leerse, continúa sin bloquear el PDF.
    }
  }

  doc
    .fillColor(COLORES.blanco)
    .font('Helvetica-Bold')
    .fontSize(compacto ? 12 : 16)
    .text('DOVI S.A.S. — Reporte Operativo de Labores', textoX, y + (compacto ? 12 : 14), {
      width: ancho - 220
    });

  if (!compacto) {
    doc
      .fillColor('#d8e8dc')
      .font('Helvetica')
      .fontSize(9.5)
      .text('Plataforma de gestión integral de servicios agrícolas', textoX, y + 36, {
        width: ancho - 220
      });
  }

  doc
    .fillColor('#e6f0e8')
    .font('Helvetica')
    .fontSize(8.5)
    .text(`Generado: ${fechaGeneracion}`, x + ancho - 190, y + (compacto ? 14 : 24), {
      width: 176,
      align: 'right'
    });

  doc.restore();
  return y + alto + 12;
}

function dibujarFiltros(doc, y, textoFiltros) {
  const x = doc.page.margins.left;
  const ancho = doc.page.width - doc.page.margins.left - doc.page.margins.right;

  doc.save();
  doc.font('Helvetica').fontSize(8.5);
  const altoTexto = doc.heightOfString(textoFiltros, { width: ancho - 20 });
  const altoCaja = Math.max(24, altoTexto + 12);

  doc
    .roundedRect(x, y, ancho, altoCaja, 4)
    .fillAndStroke(COLORES.zebra, COLORES.borde);

  doc
    .fillColor(COLORES.primario)
    .font('Helvetica-Bold')
    .fontSize(8.5)
    .text('Filtros aplicados: ', x + 10, y + 7, { continued: true })
    .fillColor(COLORES.texto)
    .font('Helvetica')
    .text(textoFiltros, { width: ancho - 20 });

  doc.restore();
  return y + altoCaja + 12;
}

function dibujarKpis(doc, y, resumen) {
  const x = doc.page.margins.left;
  const ancho = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const gap = 10;
  const items = [
    { etiqueta: 'Total Labores', valor: String(resumen.total || 0), color: COLORES.primario },
    { etiqueta: 'Completadas', valor: String(resumen.completadas || 0), color: COLORES.ok },
    { etiqueta: 'En Proceso', valor: String(resumen.en_proceso || 0), color: COLORES.proceso },
    { etiqueta: 'Canceladas', valor: String(resumen.canceladas || 0), color: COLORES.peligro },
    {
      etiqueta: 'Hectáreas Atendidas',
      valor: `${formatearHectareas(resumen.hectareas_completadas)} ha`,
      color: COLORES.acento
    }
  ];

  const anchoCaja = (ancho - gap * (items.length - 1)) / items.length;
  const altoCaja = 48;

  doc.save();
  items.forEach((item, idx) => {
    const cx = x + idx * (anchoCaja + gap);
    doc.roundedRect(cx, y, anchoCaja, altoCaja, 4).fillAndStroke(COLORES.blanco, COLORES.borde);
    doc
      .fillColor(COLORES.secundario)
      .font('Helvetica')
      .fontSize(8)
      .text(item.etiqueta, cx + 10, y + 8, { width: anchoCaja - 20 });
    doc
      .fillColor(item.color)
      .font('Helvetica-Bold')
      .fontSize(15)
      .text(item.valor, cx + 10, y + 22, { width: anchoCaja - 20 });
  });
  doc.restore();

  return y + altoCaja + 14;
}

function dibujarCabeceraTabla(doc, y) {
  const xInicio = doc.page.margins.left;
  const anchoTotal = COLUMNAS.reduce((acc, col) => acc + col.ancho, 0);
  const alto = 24;

  doc.save();
  doc.rect(xInicio, y, anchoTotal, alto).fill(COLORES.cabeceraTabla);
  doc
    .moveTo(xInicio, y + alto)
    .lineTo(xInicio + anchoTotal, y + alto)
    .strokeColor(COLORES.acento)
    .lineWidth(1)
    .stroke();

  let cursorX = xInicio;
  doc.fillColor(COLORES.primario).font('Helvetica-Bold').fontSize(8);
  COLUMNAS.forEach((col) => {
    doc.text(col.titulo, cursorX + 4, y + 8, { width: col.ancho - 8, align: col.alinear });
    cursorX += col.ancho;
  });

  doc.restore();
  return y + alto;
}

function prepararCeldasFila(r) {
  const tiempos = [];
  if (r.iniciada) tiempos.push(`I: ${r.iniciada}`);
  if (r.completada) tiempos.push(`F: ${r.completada}`);

  return {
    id: `#${r.id}\nSol. #${r.solicitud_id}`,
    fecha: `${r.fecha_programada}\n${r.hora_programada}`,
    estado: ESTADO_LABOR[r.estado] || r.estado,
    cliente: r.cliente || '—',
    predio: `${r.predio}\n(${formatearHectareas(r.area_hectareas)} ha)`,
    servicio: r.servicio || '—',
    cuadrilla: r.cuadrilla || 'Sin asignar',
    tiempos: tiempos.length ? tiempos.join('\n') : '—',
    obs: r.observaciones
      ? r.observaciones.length > 70
        ? `${r.observaciones.slice(0, 67)}...`
        : r.observaciones
      : '—'
  };
}

function medirAltoFila(doc, celdas) {
  doc.font('Helvetica').fontSize(7.8);
  let maxAlto = 18;
  COLUMNAS.forEach((col) => {
    const h = doc.heightOfString(celdas[col.clave], { width: col.ancho - 8 });
    if (h > maxAlto) maxAlto = h;
  });
  return Math.ceil(maxAlto) + 10;
}

function dibujarPiePaginas(doc) {
  const rango = doc.bufferedPageRange();
  const totalPaginas = rango.count;

  for (let i = 0; i < totalPaginas; i += 1) {
    doc.switchToPage(rango.start + i);
    const x = doc.page.margins.left;
    const ancho = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const yPie = doc.page.height - doc.page.margins.bottom + 8;

    doc.save();
    doc
      .moveTo(x, yPie - 4)
      .lineTo(x + ancho, yPie - 4)
      .strokeColor(COLORES.borde)
      .lineWidth(0.7)
      .stroke();

    doc
      .fillColor(COLORES.secundario)
      .font('Helvetica')
      .fontSize(8)
      .text('DOVI S.A.S. · Reporte operativo generado por la plataforma web', x, yPie, {
        width: ancho * 0.65,
        lineBreak: false
      })
      .text(`Página ${i + 1} de ${totalPaginas}`, x + ancho * 0.65, yPie, {
        width: ancho * 0.35,
        align: 'right',
        lineBreak: false
      });
    doc.restore();
  }
}

function generarReportePdf({ resumen, registros, filtros, catalogos }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'LETTER',
      layout: 'landscape',
      margins: { top: 36, bottom: 42, left: 40, right: 40 },
      bufferPages: true,
      info: {
        Title: 'DOVI S.A.S. - Reporte Operativo de Labores',
        Author: 'DOVI S.A.S.'
      }
    });

    const fragmentos = [];
    doc.on('data', (chunk) => fragmentos.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(fragmentos)));
    doc.on('error', reject);

    const fechaGeneracion = formatearFechaHoraBogota();
    const textoFiltros = describirFiltros(filtros, catalogos);
    const xInicio = doc.page.margins.left;
    const anchoTotal = COLUMNAS.reduce((acc, col) => acc + col.ancho, 0);
    const limiteInferior = doc.page.height - doc.page.margins.bottom - 14;

    let y = dibujarEncabezado(doc, fechaGeneracion, false);
    y = dibujarFiltros(doc, y, textoFiltros);
    y = dibujarKpis(doc, y, resumen);
    y = dibujarCabeceraTabla(doc, y);

    if (registros.length === 0) {
      doc.save();
      doc
        .rect(xInicio, y, anchoTotal, 32)
        .fillAndStroke(COLORES.blanco, COLORES.borde);
      doc
        .fillColor(COLORES.secundario)
        .font('Helvetica')
        .fontSize(9)
        .text('No se encontraron labores que coincidan con los filtros seleccionados.', xInicio, y + 11, {
          width: anchoTotal,
          align: 'center'
        });
      doc.restore();
    } else {
      registros.forEach((registro, indice) => {
        const celdas = prepararCeldasFila(registro);
        const altoFila = medirAltoFila(doc, celdas);

        if (y + altoFila > limiteInferior) {
          doc.addPage();
          y = dibujarEncabezado(doc, fechaGeneracion, true);
          y = dibujarCabeceraTabla(doc, y);
        }

        doc.save();
        const fondo = indice % 2 === 1 ? COLORES.zebra : COLORES.blanco;
        doc.rect(xInicio, y, anchoTotal, altoFila).fill(fondo);
        doc
          .moveTo(xInicio, y + altoFila)
          .lineTo(xInicio + anchoTotal, y + altoFila)
          .strokeColor(COLORES.borde)
          .lineWidth(0.5)
          .stroke();

        let cursorX = xInicio;
        COLUMNAS.forEach((col) => {
          const esEstado = col.clave === 'estado';
          doc
            .font(esEstado ? 'Helvetica-Bold' : 'Helvetica')
            .fontSize(7.8)
            .fillColor(esEstado ? colorEstado(registro.estado) : COLORES.texto)
            .text(celdas[col.clave], cursorX + 4, y + 5, {
              width: col.ancho - 8,
              align: col.alinear
            });
          cursorX += col.ancho;
        });

        doc.restore();
        y += altoFila;
      });
    }

    dibujarPiePaginas(doc);
    doc.end();
  });
}

module.exports = { generarReportePdf };
