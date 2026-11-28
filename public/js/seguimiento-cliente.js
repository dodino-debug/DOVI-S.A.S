(function () {
  var INTERVALO_MS = 15000;
  var contenedor = document.querySelector('[data-seguimiento-id]');
  if (!contenedor) return;

  var solicitudId = contenedor.getAttribute('data-seguimiento-id');
  var aviso = document.querySelector('[data-aviso-seguimiento]');
  var estadoActual = document.querySelector('[data-estado-actual]');
  var estadoSolicitud = document.querySelector('[data-estado-solicitud]');
  var fechaDeseada = document.querySelector('[data-fecha-deseada]');
  var listaPasos = document.querySelector('[data-linea-tiempo]');
  var bloqueLabor = document.querySelector('[data-bloque-labor]');
  var bloqueNovedades = document.querySelector('[data-bloque-novedades]');

  var ultimo = null;
  var enCurso = false;

  function claseInsigniaLabor(estado) {
    if (estado === 'COMPLETADA') return 'insignia--ok';
    if (estado === 'EN PROCESO') return 'insignia--proceso';
    if (estado === 'CANCELADA') return 'insignia--peligro';
    return 'insignia--aviso';
  }

  function crearParDetalle(dl, etiqueta, valor) {
    var dt = document.createElement('dt');
    dt.textContent = etiqueta;
    var dd = document.createElement('dd');
    dd.textContent = valor;
    dl.appendChild(dt);
    dl.appendChild(dd);
  }

  function pintarPasos(pasos) {
    if (!listaPasos) return;
    listaPasos.replaceChildren();
    pasos.forEach(function (paso) {
      var li = document.createElement('li');
      li.className = 'linea-tiempo__paso linea-tiempo__paso--' + paso.estado;

      var cab = document.createElement('div');
      cab.className = 'linea-tiempo__cabecera';
      var titulo = document.createElement('strong');
      titulo.textContent = paso.titulo;
      cab.appendChild(titulo);

      if (paso.fecha) {
        var fecha = document.createElement('span');
        fecha.className = 'dato-secundario';
        fecha.textContent = paso.fecha;
        cab.appendChild(fecha);
      }

      var det = document.createElement('p');
      det.className = 'linea-tiempo__detalle';
      det.textContent = paso.detalle;

      li.appendChild(cab);
      li.appendChild(det);
      listaPasos.appendChild(li);
    });
  }

  function pintarLabor(labor) {
    if (!bloqueLabor) return;
    bloqueLabor.replaceChildren();

    if (!labor) {
      var p = document.createElement('p');
      p.className = 'portal-aviso';
      p.textContent =
        'Aún no se ha programado la orden de labor para esta solicitud. Te notificaremos en cuanto quede agendada.';
      bloqueLabor.appendChild(p);
      return;
    }

    var dl = document.createElement('dl');
    dl.className = 'detalle';

    var dtOrden = document.createElement('dt');
    dtOrden.textContent = 'Orden de labor';
    var ddOrden = document.createElement('dd');
    ddOrden.appendChild(document.createTextNode('#' + labor.id + ' '));
    var badge = document.createElement('span');
    badge.className = 'insignia ' + claseInsigniaLabor(labor.estado);
    badge.textContent = labor.estadoEtiqueta;
    ddOrden.appendChild(badge);
    dl.appendChild(dtOrden);
    dl.appendChild(ddOrden);

    crearParDetalle(dl, 'Fecha y hora programada', labor.fechaProgramada + ' · ' + labor.horaProgramada);
    crearParDetalle(dl, 'Cuadrilla asignada', labor.cuadrilla || 'Por asignar');
    crearParDetalle(dl, 'Inicio real en campo', labor.iniciada || 'Pendiente de inicio');
    crearParDetalle(dl, 'Finalización real', labor.completada || 'Pendiente de finalización');
    bloqueLabor.appendChild(dl);
  }

  function pintarNovedades(novedades) {
    if (!bloqueNovedades) return;
    bloqueNovedades.replaceChildren();

    if (!novedades.length) {
      var p = document.createElement('p');
      p.className = 'formulario__dato';
      p.textContent = 'Todavía no hay reportes de avance registrados en campo.';
      bloqueNovedades.appendChild(p);
      return;
    }

    var ul = document.createElement('ul');
    ul.className = 'lista-cuadrilla';
    novedades.forEach(function (n) {
      var li = document.createElement('li');
      var autor = document.createElement('strong');
      autor.textContent = n.autor;
      var fecha = document.createElement('span');
      fecha.className = 'dato-secundario';
      fecha.textContent = n.registrada;
      var texto = document.createElement('p');
      texto.className = 'detalle__texto';
      texto.textContent = n.comentario;
      li.appendChild(autor);
      li.appendChild(fecha);
      li.appendChild(texto);
      ul.appendChild(li);
    });
    bloqueNovedades.appendChild(ul);
  }

  function pintar(datos) {
    if (estadoActual) {
      estadoActual.textContent =
        datos.laborActual && datos.laborActual.estado !== 'CANCELADA'
          ? datos.laborActual.estadoEtiqueta
          : datos.solicitud.estadoEtiqueta;
    }
    if (estadoSolicitud) estadoSolicitud.textContent = datos.solicitud.estadoEtiqueta;
    if (fechaDeseada) fechaDeseada.textContent = datos.solicitud.fechaDeseada;
    pintarPasos(datos.pasos);
    pintarLabor(datos.laborActual);
    pintarNovedades(datos.novedades);
  }

  async function actualizar() {
    if (enCurso) return;
    enCurso = true;
    try {
      var respuesta = await fetch('/api/cliente/solicitudes/' + encodeURIComponent(solicitudId), {
        headers: { Accept: 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store'
      });
      if (respuesta.status === 401 || respuesta.status === 403) {
        window.location.href = '/login';
        return;
      }
      if (!respuesta.ok) throw new Error('HTTP ' + respuesta.status);

      var datos = await respuesta.json();
      if (aviso) aviso.hidden = true;

      var huella = JSON.stringify(datos);
      if (huella !== ultimo) {
        ultimo = huella;
        pintar(datos);
      }
    } catch {
      if (aviso) aviso.hidden = false;
    } finally {
      enCurso = false;
    }
  }

  setInterval(function () { if (!document.hidden) actualizar(); }, INTERVALO_MS);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) actualizar(); });
  window.addEventListener('online', actualizar);
})();
