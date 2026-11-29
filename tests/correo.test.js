const { describe, it, mock } = require('node:test');
const assert = require('node:assert/strict');
const nodemailer = require('nodemailer');
const correoService = require('../src/services/correo.service');

function respaldarEntorno(t, overrides = {}) {
  const claves = ['NODE_ENV', 'MAIL_ENABLED', 'MAIL_USER', 'MAIL_PASS', 'MAIL_FROM', 'ADMIN_EMAIL', 'APP_URL'];
  const previo = {};
  for (const k of claves) {
    previo[k] = process.env[k];
  }

  Object.entries(overrides).forEach(([k, v]) => {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  });

  t.after(() => {
    for (const k of claves) {
      if (previo[k] === undefined) delete process.env[k];
      else process.env[k] = previo[k];
    }
    mock.restoreAll();
  });
}

describe('correo.service — Guardias de seguridad, resiliencia y plantillas', () => {
  it('omite automáticamente envíos hacia dominios .test, .example y .local sin conectar a SMTP', async (t) => {
    respaldarEntorno(t, {
      NODE_ENV: 'development',
      MAIL_ENABLED: 'true',
      MAIL_USER: 'dovi@gmail.com',
      MAIL_PASS: 'app-password-1234'
    });

    const spyTransport = mock.method(nodemailer, 'createTransport', () => {
      throw new Error('No debe crear transporter para dominios de prueba');
    });
    mock.method(console, 'log', () => {});

    for (const correo of ['cliente@dovi.test', 'bot@spam.example', 'interno@dev.local']) {
      const res = await correoService.enviarCorreo({
        para: correo,
        asunto: 'Prueba',
        texto: 'Contenido',
        html: '<p>Contenido</p>'
      });
      assert.equal(res.enviado, false);
      assert.equal(res.omitido, true);
      assert.equal(res.motivo, 'dominio_prueba');
    }

    assert.equal(spyTransport.mock.callCount(), 0);
  });

  it('no intenta conectar al SMTP cuando MAIL_ENABLED=false o NODE_ENV=test', async (t) => {
    respaldarEntorno(t, {
      NODE_ENV: 'development',
      MAIL_ENABLED: 'false',
      MAIL_USER: 'dovi@gmail.com',
      MAIL_PASS: 'app-password-1234'
    });

    const spyTransport = mock.method(nodemailer, 'createTransport', () => {
      throw new Error('No debe conectar a SMTP cuando MAIL_ENABLED=false');
    });
    mock.method(console, 'log', () => {});

    const resDeshabilitado = await correoService.enviarCorreo({
      para: 'cliente@empresa.com',
      asunto: 'Aviso',
      texto: 'Hola',
      html: '<p>Hola</p>'
    });
    assert.equal(resDeshabilitado.enviado, false);
    assert.equal(resDeshabilitado.motivo, 'deshabilitado');

    process.env.MAIL_ENABLED = 'true';
    process.env.NODE_ENV = 'test';
    const resTest = await correoService.enviarCorreo({
      para: 'cliente@empresa.com',
      asunto: 'Aviso',
      texto: 'Hola',
      html: '<p>Hola</p>'
    });
    assert.equal(resTest.enviado, false);
    assert.equal(resTest.motivo, 'entorno_test');
    assert.equal(spyTransport.mock.callCount(), 0);
  });

  it('captura errores del transporter SMTP sin lanzar excepción hacia el controlador', async (t) => {
    respaldarEntorno(t, {
      NODE_ENV: 'production',
      MAIL_ENABLED: 'true',
      MAIL_USER: 'dovi@gmail.com',
      MAIL_PASS: 'app-password-1234',
      MAIL_FROM: 'DOVI S.A.S. <dovi@gmail.com>'
    });

    mock.method(nodemailer, 'createTransport', () => ({
      async sendMail() {
        throw new Error('EAUTH Invalid login');
      }
    }));
    const spyErr = mock.method(console, 'error', () => {});

    const res = await correoService.enviarCorreo({
      para: 'real@cliente.com',
      asunto: 'Notificación crítica',
      texto: 'Detalle',
      html: '<p>Detalle</p>'
    });

    assert.equal(res.enviado, false);
    assert.equal(res.omitido, false);
    assert.match(res.error, /Invalid login/);
    assert.equal(spyErr.mock.callCount(), 1);
  });

  it('envía correo HTML y texto plano con servicio Gmail y escapa HTML en funciones semánticas', async (t) => {
    respaldarEntorno(t, {
      NODE_ENV: 'production',
      MAIL_ENABLED: 'true',
      MAIL_USER: 'sasdovi67@gmail.com',
      MAIL_PASS: 'app-password-1234',
      MAIL_FROM: 'DOVI S.A.S. <sasdovi67@gmail.com>',
      ADMIN_EMAIL: 'sasdovi67@gmail.com',
      APP_URL: 'https://dovi.example.com'
    });

    const enviados = [];
    let configUsada = null;
    mock.method(nodemailer, 'createTransport', (cfg) => {
      configUsada = cfg;
      return {
        async sendMail(opciones) {
          enviados.push(opciones);
          return { messageId: 'ok-1' };
        }
      };
    });

    const r1 = await correoService.notificarNuevoProspectoAdmin({
      nombre_completo: 'María <script>alert(1)</script>',
      empresa_o_finca: 'Finca El Palmar',
      telefono: '3137825212',
      correo: 'maria@palmar.co',
      municipio: 'Aguachica',
      servicio_interes: 'Siembra',
      mensaje: 'Cotización'
    });
    assert.equal(r1.enviado, true);
    assert.equal(configUsada.service, 'gmail');
    assert.equal(configUsada.auth.user, 'sasdovi67@gmail.com');
    assert.equal(enviados[0].to, 'sasdovi67@gmail.com');
    assert.ok(!enviados[0].html.includes('<script>'));
    assert.ok(enviados[0].html.includes('&lt;script&gt;'));

    const r2 = await correoService.notificarCambioEstadoSolicitudCliente(
      { nombre: 'Pedro', correo: 'pedro@finca.co' },
      { id: 15, servicio: 'Cosecha', predio: 'Norte', fecha_deseada: '2026-12-10', accion: 'RECHAZADA', motivo: 'Sin cupo' }
    );
    assert.equal(r2.enviado, true);
    assert.equal(enviados[1].to, 'pedro@finca.co');
    assert.ok(enviados[1].text.includes('Sin cupo'));

    const r3 = await correoService.notificarLaborAsignadaEmpleado(
      { nombre: 'Luis', correo: 'luis@campo.co' },
      { id: 8, servicio: 'Mantenimiento', predio: 'Sur', fecha_programada: '2026-12-11', hora_programada: '07:00' }
    );
    assert.equal(r3.enviado, true);

    const r4 = await correoService.notificarCambioLaborCliente(
      { nombre: 'Pedro', correo: 'pedro@finca.co' },
      { id: 8, solicitud_id: 15, servicio: 'Mantenimiento', predio: 'Sur', fecha_programada: '2026-12-11', hora_programada: '07:00' },
      'COMPLETADA'
    );
    assert.equal(r4.enviado, true);

    const r5 = await correoService.notificarNovedadAdmin(
      { id: 8, servicio: 'Mantenimiento', predio: 'Sur' },
      { comentario: 'Avance del 80%' },
      { nombre: 'Luis' }
    );
    assert.equal(r5.enviado, true);
    assert.equal(enviados.length, 5);
  });
});
