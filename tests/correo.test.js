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

  it('envía correo HTML y texto plano con servicio Gmail, escapa HTML y omite IDs internos (#<id>)', async (t) => {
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

    const r2 = await correoService.notificarNuevaSolicitudAdmin({
      id: 6,
      cliente_nombre: 'Pedro Gómez',
      predio: 'Hacienda Norte',
      servicio: 'Cosecha de Palma',
      fecha_deseada: '2026-12-10'
    });
    assert.equal(r2.enviado, true);
    assert.ok(enviados[1].subject.includes('Cosecha de Palma'));

    const r3 = await correoService.notificarCambioEstadoSolicitudCliente(
      { nombre: 'Pedro', correo: 'pedro@finca.co' },
      { id: 15, servicio: 'Cosecha', predio: 'Norte', fecha_deseada: '2026-12-10', accion: 'APROBADA', motivo: 'Confirmado' }
    );
    assert.equal(r3.enviado, true);
    assert.equal(enviados[2].to, 'pedro@finca.co');
    assert.ok(enviados[2].text.includes('Confirmado'));
    assert.ok(enviados[2].html.includes('Tu solicitud de servicio fue aprobada'));

    const r4 = await correoService.notificarLaborAsignadaEmpleado(
      { nombre: 'Luis', correo: 'luis@campo.co' },
      { id: 8, servicio: 'Mantenimiento', predio: 'Sur', fecha_programada: '2026-12-11', hora_programada: '07:00' }
    );
    assert.equal(r4.enviado, true);

    const r5 = await correoService.notificarCambioLaborCliente(
      { nombre: 'Pedro', correo: 'pedro@finca.co' },
      { id: 8, solicitud_id: 15, servicio: 'Mantenimiento', predio: 'Sur', fecha_programada: '2026-12-11', hora_programada: '07:00' },
      'COMPLETADA'
    );
    assert.equal(r5.enviado, true);

    const r6 = await correoService.notificarNovedadAdmin(
      { id: 8, servicio: 'Mantenimiento', predio: 'Sur', fecha_programada: '2026-12-11' },
      { comentario: 'Avance del 80%' },
      { nombre: 'Luis' }
    );
    assert.equal(r6.enviado, true);
    assert.equal(enviados.length, 6);

    for (const correo of enviados) {
      const textoVisibleHtml = correo.html.replace(/<[^>]+>/g, ' ');
      assert.doesNotMatch(correo.subject, /#\d+/, `El asunto no debe exponer IDs internos: ${correo.subject}`);
      assert.doesNotMatch(correo.text, /#\d+/, `El texto plano no debe exponer IDs internos: ${correo.text}`);
      assert.doesNotMatch(textoVisibleHtml, /#\d+/, `El HTML no debe exponer IDs internos en ${correo.subject}`);
    }
  });

  it('notificarBienvenidaCliente usa la URL pública de Render por defecto, incluye clave temporal y escapa HTML', async (t) => {
    respaldarEntorno(t, {
      NODE_ENV: 'production',
      MAIL_ENABLED: 'true',
      MAIL_USER: 'sasdovi67@gmail.com',
      MAIL_PASS: 'app-password-1234',
      APP_URL: undefined
    });

    const enviados = [];
    mock.method(nodemailer, 'createTransport', () => ({
      async sendMail(opciones) {
        enviados.push(opciones);
        return { messageId: 'ok-bienvenida' };
      }
    }));

    const claveTemp = 'Temp<Clave>&2026!';
    const res = await correoService.notificarBienvenidaCliente(
      { nombre: 'Ana <b>Productora</b>', correo: 'ana@finca.co' },
      claveTemp
    );

    assert.equal(res.enviado, true);
    assert.equal(enviados.length, 1);
    const correo = enviados[0];

    assert.equal(correo.to, 'ana@finca.co');
    assert.ok(correo.text.includes(claveTemp));
    assert.ok(correo.text.includes('https://dovi-s-a-s-1nsj.onrender.com/login'));
    assert.match(correo.text, /cambiar.*contraseña temporal.*primera vez/i);
    assert.ok(!correo.text.includes('localhost'));

    assert.ok(correo.html.includes('href="https://dovi-s-a-s-1nsj.onrender.com/login"'));
    assert.ok(!correo.html.includes('<b>Productora</b>'));
    assert.ok(correo.html.includes('Ana &lt;b&gt;Productora&lt;/b&gt;'));
    assert.ok(!correo.html.includes('<Clave>'));
    assert.ok(correo.html.includes('Temp&lt;Clave&gt;&amp;2026!'));
  });

  it('notificarBienvenidaCliente respeta APP_URL sin barras finales duplicadas y nunca registra la clave temporal en logs', async (t) => {
    respaldarEntorno(t, {
      NODE_ENV: 'production',
      MAIL_ENABLED: 'true',
      MAIL_USER: 'sasdovi67@gmail.com',
      MAIL_PASS: 'app-password-1234',
      APP_URL: 'https://portal.dovi.com.co///'
    });

    const enviados = [];
    mock.method(nodemailer, 'createTransport', () => ({
      async sendMail(opciones) {
        enviados.push(opciones);
        return { messageId: 'ok-custom-url' };
      }
    }));

    const resProd = await correoService.notificarBienvenidaCliente(
      { nombre: 'Carlos', correo: 'carlos@finca.co' },
      'ClaveSuperSecreta99!'
    );
    assert.equal(resProd.enviado, true);
    assert.ok(enviados[0].html.includes('href="https://portal.dovi.com.co/login"'));
    assert.ok(!enviados[0].html.includes('com.co//login'));

    // En desarrollo con MAIL_ENABLED=false, el log jamás debe exponer la contraseña temporal
    process.env.NODE_ENV = 'development';
    process.env.MAIL_ENABLED = 'false';
    const logs = [];
    mock.method(console, 'log', (...args) => logs.push(args.join(' ')));

    const resDev = await correoService.notificarBienvenidaCliente(
      { nombre: 'Carlos', correo: 'carlos@finca.co' },
      'ClaveSuperSecreta99!'
    );
    assert.equal(resDev.enviado, false);
    assert.equal(resDev.motivo, 'deshabilitado');
    assert.ok(logs.length > 0);
    assert.ok(!logs.join('\n').includes('ClaveSuperSecreta99!'));
  });

  it('notificarBienvenidaEmpleado incluye rol, clave temporal, URL /login por defecto, escape XSS, sin #<id> y sin fuga en logs', async (t) => {
    respaldarEntorno(t, {
      NODE_ENV: 'production',
      MAIL_ENABLED: 'true',
      MAIL_USER: 'sasdovi67@gmail.com',
      MAIL_PASS: 'app-password-1234',
      APP_URL: undefined
    });

    const enviados = [];
    mock.method(nodemailer, 'createTransport', () => ({
      async sendMail(opciones) {
        enviados.push(opciones);
        return { messageId: 'ok-empleado' };
      }
    }));

    const claveTemp = 'Campo<Clave>&2026!';
    const res = await correoService.notificarBienvenidaEmpleado(
      {
        id: 42,
        nombre: 'Jorge <img src=x onerror=alert(1)>',
        correo: 'jorge@dovi.co',
        rol: 'supervisor'
      },
      claveTemp
    );

    assert.equal(res.enviado, true);
    assert.equal(enviados.length, 1);
    const correo = enviados[0];
    const textoVisibleHtml = correo.html.replace(/<[^>]+>/g, ' ');

    assert.equal(correo.to, 'jorge@dovi.co');
    assert.ok(correo.text.includes('Supervisor'));
    assert.ok(correo.text.includes(claveTemp));
    assert.ok(correo.text.includes('https://dovi-s-a-s-1nsj.onrender.com/login'));
    assert.match(correo.text, /cambiar.*contraseña temporal.*primera vez/i);
    assert.ok(!correo.text.includes('localhost'));

    assert.ok(correo.html.includes('href="https://dovi-s-a-s-1nsj.onrender.com/login"'));
    assert.ok(correo.html.includes('Supervisor'));
    assert.ok(!correo.html.includes('<img src=x'));
    assert.ok(correo.html.includes('&lt;img src=x onerror=alert(1)&gt;'));
    assert.ok(correo.html.includes('Campo&lt;Clave&gt;&amp;2026!'));

    assert.doesNotMatch(correo.subject, /#\d+/);
    assert.doesNotMatch(correo.text, /#\d+/);
    assert.doesNotMatch(textoVisibleHtml, /#\d+/);

    // En desarrollo con MAIL_ENABLED=false, nunca debe filtrar la contraseña temporal en consola
    process.env.NODE_ENV = 'development';
    process.env.MAIL_ENABLED = 'false';
    const logs = [];
    mock.method(console, 'log', (...args) => logs.push(args.join(' ')));

    const resDev = await correoService.notificarBienvenidaEmpleado(
      { nombre: 'Jorge', correo: 'jorge@dovi.co', rol: 'empleado' },
      'SecretaEmpleado88!'
    );
    assert.equal(resDev.enviado, false);
    assert.equal(resDev.motivo, 'deshabilitado');
    assert.ok(logs.length > 0);
    assert.ok(!logs.join('\n').includes('SecretaEmpleado88!'));
  });
});
