const { describe, it, mock } = require('node:test');
const assert = require('node:assert/strict');
const { validationResult } = require('express-validator');
const {
  validarProspectoPublico,
  validarEstadoProspecto
} = require('../src/validators/prospecto.validator');
const Prospecto = require('../src/models/prospecto.model');
const notificacionesService = require('../src/services/notificaciones.service');
const prospectosService = require('../src/services/prospectos.service');
const publicoController = require('../src/controllers/publico.controller');

async function ejecutarValidadores(validadores, body) {
  const req = { body, query: {}, params: {} };
  for (const v of validadores) {
    await v.run(req);
  }
  return validationResult(req);
}

describe('prospecto.validator — Validación del formulario público y estados', () => {
  it('acepta un prospecto válido completo', async () => {
    const res = await ejecutarValidadores(validarProspectoPublico, {
      nombre_completo: 'María Fernanda Gómez',
      empresa_o_finca: 'Finca El Palmar',
      telefono: '+57 300 456 7890',
      correo: 'maria@palmar.co',
      municipio: 'Aguachica',
      servicio_interes: 'Cosecha de palma de aceite',
      mensaje: 'Requerimos cuadrilla para 25 hectáreas.'
    });
    assert.equal(res.isEmpty(), true);
  });

  it('rechaza campos obligatorios faltantes, correo inválido o teléfono muy corto', async () => {
    const resVacio = await ejecutarValidadores(validarProspectoPublico, {});
    assert.equal(resVacio.isEmpty(), false);

    const resCorreo = await ejecutarValidadores(validarProspectoPublico, {
      nombre_completo: 'Carlos Ruiz',
      telefono: '3001234567',
      correo: 'correo-invalido'
    });
    assert.equal(resCorreo.isEmpty(), false);

    const resTel = await ejecutarValidadores(validarProspectoPublico, {
      nombre_completo: 'Carlos Ruiz',
      telefono: '123',
      correo: 'carlos@finca.co'
    });
    assert.equal(resTel.isEmpty(), false);
  });

  it('valida estrictamente los 4 estados permitidos para prospectos', async () => {
    for (const valido of ['NUEVO', 'CONTACTADO', 'CONVERTIDO', 'DESCARTADO']) {
      const res = await ejecutarValidadores(validarEstadoProspecto, { estado: valido });
      assert.equal(res.isEmpty(), true);
    }

    const resInvalido = await ejecutarValidadores(validarEstadoProspecto, { estado: 'ELIMINADO' });
    assert.equal(resInvalido.isEmpty(), false);
  });
});

describe('prospectos.service y publico.controller — Protección anti-spam Honeypot', () => {
  it('detecta correctamente cuando el campo honeypot sitio_web fue llenado por un bot', () => {
    assert.equal(prospectosService.esHoneypotActivado({ sitio_web: '' }), false);
    assert.equal(prospectosService.esHoneypotActivado({ sitio_web: '   ' }), false);
    assert.equal(prospectosService.esHoneypotActivado({}), false);
    assert.equal(prospectosService.esHoneypotActivado({ sitio_web: 'https://spam.example' }), true);
  });

  it('descarta silenciosamente el registro y no guarda ni notifica si sitio_web tiene contenido', async (t) => {
    t.after(() => mock.restoreAll());
    const spyCrear = mock.method(Prospecto, 'crear', async () => 1);
    const spyNotif = mock.method(notificacionesService, 'notificarNuevoProspecto', async () => {});

    const resultado = await prospectosService.registrarProspectoPublico({
      nombre_completo: 'Bot Spammer',
      telefono: '3001234567',
      correo: 'bot@spam.test',
      sitio_web: 'http://spam-bot.test'
    });

    assert.equal(resultado.honeypot, true);
    assert.equal(resultado.guardado, false);
    assert.equal(spyCrear.mock.callCount(), 0);
    assert.equal(spyNotif.mock.callCount(), 0);
  });

  it('el middleware interceptarHoneypot responde redirección de éxito falso sin invocar next()', () => {
    let destino = null;
    let tipoFlash = null;
    let llamoNext = false;

    const req = { body: { sitio_web: 'http://bot.example' } };
    const res = {
      redirigir(url, tipo) {
        destino = url;
        tipoFlash = tipo;
      }
    };

    publicoController.interceptarHoneypot(req, res, () => {
      llamoNext = true;
    });

    assert.equal(llamoNext, false);
    assert.equal(destino, '/quiero-ser-cliente');
    assert.equal(tipoFlash, 'ok');
  });

  it('asigna fotografías .avif correctas y fallback seguro a servicios editoriales', () => {
    const cosecha = publicoController.enriquecerServicioEditorial(
      { id: 1, nombre: 'Cosecha de palma de aceite', descripcion: '' },
      0
    );
    assert.equal(cosecha.imagen, '/img/servicio-cosecha.avif');

    const nuevo = publicoController.enriquecerServicioEditorial(
      { id: 9, nombre: 'Fertilización orgánica', descripcion: 'Aplicación controlada' },
      2
    );
    assert.ok(nuevo.imagen.endsWith('.avif'));
    assert.equal(nuevo.descripcion, 'Aplicación controlada');
  });

  it('construye enlaces reales de contacto (WhatsApp, tel y mailto) desde variables de entorno', (t) => {
    const telPrev = process.env.ADMIN_TELEFONO;
    const mailPrev = process.env.ADMIN_EMAIL;
    t.after(() => {
      if (telPrev === undefined) delete process.env.ADMIN_TELEFONO;
      else process.env.ADMIN_TELEFONO = telPrev;
      if (mailPrev === undefined) delete process.env.ADMIN_EMAIL;
      else process.env.ADMIN_EMAIL = mailPrev;
    });

    process.env.ADMIN_TELEFONO = '313 782-5212';
    process.env.ADMIN_EMAIL = 'admin@dovi.co';

    const contacto = prospectosService.obtenerContactoPublico();
    assert.equal(contacto.telefono, '313 782-5212');
    assert.equal(contacto.telUrl, 'tel:+573137825212');
    assert.ok(contacto.whatsappUrl.startsWith('https://wa.me/573137825212?text='));
    assert.equal(contacto.correo, 'admin@dovi.co');
    assert.ok(contacto.mailtoUrl.startsWith('mailto:admin@dovi.co?subject='));
  });

  it('guarda el prospecto y dispara la notificación al Admin cuando es un envío legítimo', async (t) => {
    t.after(() => mock.restoreAll());
    const spyCrear = mock.method(Prospecto, 'crear', async () => 42);
    const spyNotif = mock.method(notificacionesService, 'notificarNuevoProspecto', async () => {});

    const resultado = await prospectosService.registrarProspectoPublico({
      nombre_completo: 'Pedro Martínez',
      empresa_o_finca: 'Hacienda La Esperanza',
      telefono: '3112223344',
      correo: 'PEDRO@ESPERANZA.CO',
      municipio: 'San Alberto',
      servicio_interes: 'Siembra',
      mensaje: 'Necesito cotización',
      sitio_web: ''
    });

    assert.equal(resultado.honeypot, false);
    assert.equal(resultado.guardado, true);
    assert.equal(resultado.id, 42);
    assert.equal(spyCrear.mock.callCount(), 1);
    assert.equal(spyNotif.mock.callCount(), 1);
    assert.equal(spyNotif.mock.calls[0].arguments[0], 42);
  });
});
