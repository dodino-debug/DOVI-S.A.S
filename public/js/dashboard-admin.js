(function () {
  var INTERVALO_MS = 15000;

  var filas = document.querySelector('[data-filas]');
  var aviso = document.querySelector('[data-aviso]');
  var bloqueEstados = document.querySelector('[data-distribucion-estados]');
  var bloqueServicios = document.querySelector('[data-servicios-top]');
  var serviciosVacio = document.querySelector('[data-servicios-vacio]');
  var servicioPlantilla = document.querySelector('[data-servicio-plantilla]');
  var bloqueNovedades = document.querySelector('[data-novedades-recientes]');
  if (!filas) return;

  var ultimo = null;
  var enCurso = false;

  function celda(texto, clase) {
    var td = document.createElement('td');
    if (clase) td.className = clase;
    td.textContent = texto;
    return td;
  }

  function crearFila(s) {
    var tr = document.createElement('tr');
    tr.appendChild(celda('#' + s.id, 'id'));
    tr.appendChild(celda(s.cliente, 'cliente'));
    tr.appendChild(celda(s.predio));
    tr.appendChild(celda(s.labor));
    tr.appendChild(celda(s.fechaDeseada));

    var td = document.createElement('td');
    var acciones = document.createElement('div');
    acciones.className = 'acciones';

    var revisar = document.createElement('a');
    revisar.className = 'boton';
    revisar.href = '/admin/solicitudes/' + encodeURIComponent(s.id);
    revisar.textContent = 'Revisar';

    var programar = document.createElement('a');
    programar.className = 'boton boton--secundario';
    programar.href = '/admin/labores/nueva?solicitud=' + encodeURIComponent(s.id);
    programar.textContent = 'Programar';

    acciones.appendChild(revisar);
    acciones.appendChild(programar);
    td.appendChild(acciones);
    tr.appendChild(td);
    return tr;
  }

  function crearFilaVacia() {
    var tr = document.createElement('tr');
    var td = celda('No hay solicitudes pendientes por revisar.', 'vacio');
    td.colSpan = 6;
    tr.appendChild(td);
    return tr;
  }

  function crearItemBarra(etiqueta, valorTexto, porcentaje, claseProgreso) {
    var cont = document.createElement('div');
    cont.className = 'barra-item';

    var cab = document.createElement('div');
    cab.className = 'barra-item__cabecera';

    var spanEtiq = document.createElement('span');
    spanEtiq.className = 'barra-item__etiqueta';
    spanEtiq.textContent = etiqueta;

    var spanVal = document.createElement('span');
    spanVal.className = 'barra-item__valor';
    spanVal.textContent = valorTexto;

    cab.appendChild(spanEtiq);
    cab.appendChild(spanVal);

    var prog = document.createElement('progress');
    prog.className = 'barra-progreso barra-progreso--' + claseProgreso;
    prog.max = 100;
    prog.value = Number(porcentaje) || 0;
    prog.setAttribute('aria-label', etiqueta + ': ' + prog.value + '%');

    cont.appendChild(cab);
    cont.appendChild(prog);
    return cont;
  }

  function pintarEstados(items) {
    if (!bloqueEstados || !Array.isArray(items)) return;
    bloqueEstados.replaceChildren();
    items.forEach(function (item) {
      bloqueEstados.appendChild(
        crearItemBarra(
          item.etiqueta,
          item.cantidad + ' (' + item.porcentaje + '%)',
          item.porcentaje,
          item.clase
        )
      );
    });
  }

  function pintarServicios(items) {
    if (!bloqueServicios || !serviciosVacio || !servicioPlantilla || !Array.isArray(items)) return;
    bloqueServicios.replaceChildren(...items.map(function (srv) {
      var tarjeta = servicioPlantilla.content.cloneNode(true);
      tarjeta.querySelector('.servicio-ranking__nombre').textContent = srv.nombre;
      tarjeta.querySelector('.servicio-ranking__cantidad').textContent = srv.total;
      tarjeta.querySelector('.servicio-ranking__unidad').textContent = srv.total === 1 ? 'solicitud' : 'solicitudes';
      return tarjeta;
    }));
    bloqueServicios.hidden = items.length === 0;
    serviciosVacio.hidden = items.length > 0;
  }

  function pintarNovedades(items) {
    if (!bloqueNovedades || !Array.isArray(items)) return;
    bloqueNovedades.replaceChildren();
    if (items.length === 0) {
      var p = document.createElement('p');
      p.className = 'vacio';
      p.textContent = 'Aún no se han registrado novedades de campo.';
      bloqueNovedades.appendChild(p);
      return;
    }

    var ul = document.createElement('ul');
    ul.className = 'actividad-lista';

    items.forEach(function (n) {
      var li = document.createElement('li');
      li.className = 'actividad-item';

      var cab = document.createElement('div');
      cab.className = 'actividad-item__cabecera';

      var info = document.createElement('div');
      var autor = document.createElement('strong');
      autor.textContent = n.autor;
      var meta = document.createElement('span');
      meta.className = 'dato-secundario';
      meta.textContent = n.servicio + ' · ' + n.predio + ' · ' + n.estadoLabor + ' · ' + n.registrada;
      info.appendChild(autor);
      info.appendChild(meta);

      var enlace = document.createElement('a');
      enlace.className = 'boton boton--secundario';
      enlace.href = '/admin/labores/' + encodeURIComponent(n.laborId);
      enlace.textContent = 'Ver labor #' + n.laborId;

      cab.appendChild(info);
      cab.appendChild(enlace);

      var texto = document.createElement('p');
      texto.className = 'actividad-item__texto';
      texto.textContent = n.comentario;

      li.appendChild(cab);
      li.appendChild(texto);
      ul.appendChild(li);
    });

    bloqueNovedades.appendChild(ul);
  }

  function pintar(datos) {
    [
      'pendientes',
      'laboresActivas',
      'laboresHoy',
      'completadasMes',
      'empleadosEnCampo',
      'totalLabores'
    ].forEach(function (clave) {
      var el = document.querySelector('[data-metrica="' + clave + '"]');
      if (el && datos[clave] !== undefined) el.textContent = String(datos[clave]);
    });

    var elHa = document.querySelector('[data-metrica="hectareasTrabajadas"]');
    if (elHa && datos.hectareasTrabajadas !== undefined) {
      elHa.textContent = Number(datos.hectareasTrabajadas).toLocaleString('es-CO', {
        maximumFractionDigits: 2
      });
    }

    pintarEstados(datos.distribucionEstados);
    pintarServicios(datos.serviciosTop);
    pintarNovedades(datos.novedades);

    filas.replaceChildren();
    if (datos.solicitudes.length === 0) {
      filas.appendChild(crearFilaVacia());
    } else {
      datos.solicitudes.forEach(function (s) { filas.appendChild(crearFila(s)); });
    }
  }

  async function actualizar() {
    if (enCurso) return;
    enCurso = true;
    try {
      var respuesta = await fetch('/api/admin/dashboard', {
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
