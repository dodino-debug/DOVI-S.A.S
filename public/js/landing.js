(function () {
  /* Menú móvil */
  var navToggle = document.querySelector('[data-nav-toggle]');
  var navMenu = document.getElementById('menu-publico');
  if (navToggle && navMenu) {
    navToggle.addEventListener('click', function () {
      var abierto = navMenu.classList.toggle('abierto');
      navToggle.setAttribute('aria-expanded', String(abierto));
    });
    navMenu.querySelectorAll('a').forEach(function (enlace) {
      enlace.addEventListener('click', function () {
        navMenu.classList.remove('abierto');
        navToggle.setAttribute('aria-expanded', 'false');
      });
    });
  }

  /* Controles del carrusel de servicios en tablet/móvil */
  var pista = document.querySelector('[data-carrusel-pista]');
  var btnPrev = document.querySelector('[data-carrusel-prev]');
  var btnNext = document.querySelector('[data-carrusel-next]');
  if (pista && btnPrev && btnNext) {
    var desplazar = function (direccion) {
      var paso = Math.max(260, Math.round(pista.clientWidth * 0.8));
      pista.scrollBy({ left: direccion * paso, behavior: 'smooth' });
    };
    btnPrev.addEventListener('click', function () { desplazar(-1); });
    btnNext.addEventListener('click', function () { desplazar(1); });
  }

  /* Burbuja flotante de contacto */
  var rootContacto = document.querySelector('[data-contacto-root]');
  var toggleContacto = document.querySelector('[data-contacto-toggle]');
  var panelContacto = document.querySelector('[data-contacto-panel]');
  var cerrarContacto = document.querySelector('[data-contacto-cerrar]');
  var irFormContacto = document.querySelector('[data-contacto-ir-form]');

  function cambiarPanel(abrir) {
    if (!panelContacto || !toggleContacto) return;
    panelContacto.hidden = !abrir;
    toggleContacto.setAttribute('aria-expanded', String(abrir));
  }

  if (toggleContacto && panelContacto) {
    toggleContacto.addEventListener('click', function () {
      cambiarPanel(panelContacto.hidden);
    });

    if (cerrarContacto) {
      cerrarContacto.addEventListener('click', function () { cambiarPanel(false); });
    }

    if (irFormContacto) {
      irFormContacto.addEventListener('click', function () { cambiarPanel(false); });
    }

    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && !panelContacto.hidden) {
        cambiarPanel(false);
      }
    });

    document.addEventListener('click', function (ev) {
      if (rootContacto && !panelContacto.hidden && !rootContacto.contains(ev.target)) {
        cambiarPanel(false);
      }
    });
  }
})();
