(() => {
  const SELECTOR_BOTONES_ENVIO = 'button[type="submit"], button:not([type]), input[type="submit"]';

  function esFormularioPost(elemento) {
    return (
      elemento &&
      elemento.tagName === 'FORM' &&
      String(elemento.getAttribute('method') || elemento.method || 'GET').toUpperCase() === 'POST'
    );
  }

  function marcarBotonesProcesando(form, submitter) {
    const botones = Array.from(form.querySelectorAll(SELECTOR_BOTONES_ENVIO));
    if (submitter && !botones.includes(submitter)) {
      botones.push(submitter);
    }

    botones.forEach((boton) => {
      if (boton.tagName === 'INPUT') {
        if (!boton.dataset.textoOriginal) boton.dataset.textoOriginal = boton.value;
        if (!submitter || boton === submitter) boton.value = 'Procesando...';
      } else if (boton.textContent && boton.textContent.trim().length > 0) {
        if (!boton.dataset.textoOriginal) boton.dataset.textoOriginal = boton.textContent;
        if (!submitter || boton === submitter) boton.textContent = 'Procesando...';
      }
      boton.disabled = true;
    });
  }

  function restaurarFormularios() {
    document.querySelectorAll('form[data-enviando="true"]').forEach((form) => {
      delete form.dataset.enviando;
      form.querySelectorAll(SELECTOR_BOTONES_ENVIO).forEach((boton) => {
        boton.disabled = false;
        if (boton.dataset.textoOriginal) {
          if (boton.tagName === 'INPUT') boton.value = boton.dataset.textoOriginal;
          else boton.textContent = boton.dataset.textoOriginal;
          delete boton.dataset.textoOriginal;
        }
      });
    });
  }

  // Fase de captura: bloquea de inmediato envíos duplicados antes de otros listeners (como confirmar.js)
  document.addEventListener(
    'submit',
    (event) => {
      const form = event.target;
      if (!esFormularioPost(form)) return;
      if (form.dataset.enviando === 'true') {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    true
  );

  // Fase de burbujeo en window: corre después de validaciones y confirmaciones sobre document
  window.addEventListener('submit', (event) => {
    const form = event.target;
    if (!esFormularioPost(form)) return;
    if (event.defaultPrevented) return;

    if (form.dataset.enviando === 'true') {
      event.preventDefault();
      return;
    }

    if (typeof form.checkValidity === 'function' && !form.noValidate && !form.checkValidity()) {
      return;
    }

    form.dataset.enviando = 'true';
    marcarBotonesProcesando(form, event.submitter || null);
  });

  // Si el navegador restaura la página desde bfcache (botón Atrás), rehabilita los formularios
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) restaurarFormularios();
  });
})();
