(() => {
  const raiz = document.documentElement;
  const clave = 'dovi.tema';

  try {
    if (localStorage.getItem(clave) === 'oscuro') raiz.dataset.tema = 'oscuro';
  } catch {
    // El botón sigue funcionando si el navegador bloquea el almacenamiento.
  }

  document.addEventListener('DOMContentLoaded', () => {
    const boton = document.querySelector('.tema-boton');
    if (!boton) return;

    function actualizarBoton() {
      const oscuro = raiz.dataset.tema === 'oscuro';
      boton.setAttribute('aria-pressed', String(oscuro));
      boton.title = oscuro ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro';
    }

    boton.addEventListener('click', () => {
      raiz.dataset.tema = raiz.dataset.tema === 'oscuro' ? 'claro' : 'oscuro';
      actualizarBoton();

      try {
        localStorage.setItem(clave, raiz.dataset.tema);
      } catch {
        // La elección se mantiene en esta página.
      }
    });

    actualizarBoton();
    boton.hidden = false;
  });
})();
