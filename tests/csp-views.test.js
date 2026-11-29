const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ejs = require('ejs');

const DIR_VISTAS = path.join(__dirname, '..', 'src', 'views');

function recolectarVistasEjs(directorio) {
  const archivos = [];
  for (const entrada of fs.readdirSync(directorio, { withFileTypes: true })) {
    const ruta = path.join(directorio, entrada.name);
    if (entrada.isDirectory()) {
      archivos.push(...recolectarVistasEjs(ruta));
    } else if (entrada.name.endsWith('.ejs')) {
      archivos.push(ruta);
    }
  }
  return archivos;
}

describe('Guardia estática de CSP y compilación de vistas EJS', () => {
  const vistas = recolectarVistasEjs(DIR_VISTAS);

  it('encuentra las plantillas EJS del proyecto', () => {
    assert.ok(vistas.length > 0, 'Debe existir al menos una plantilla EJS');
  });

  it('no contiene estilos inline (style=), scripts inline ni eventos on*=', () => {
    const hallazgos = [];

    for (const archivo of vistas) {
      const relativo = path.relative(path.join(__dirname, '..'), archivo);
      const lineas = fs.readFileSync(archivo, 'utf8').split(/\r?\n/);

      lineas.forEach((linea, idx) => {
        if (/\bstyle\s*=/i.test(linea)) {
          hallazgos.push(`${relativo}:${idx + 1} -> estilo inline detectado`);
        }
        if (/<script(?![^>]*\bsrc=)/i.test(linea)) {
          hallazgos.push(`${relativo}:${idx + 1} -> bloque <script> inline detectado`);
        }
        if (/\bon(click|submit|change|input|load|error|mouseover|keydown|keyup)\s*=/i.test(linea)) {
          hallazgos.push(`${relativo}:${idx + 1} -> manejador inline on*= detectado`);
        }
      });
    }

    assert.deepEqual(hallazgos, [], `Violaciones de CSP encontradas:\n${hallazgos.join('\n')}`);
  });

  it('compila todas las plantillas EJS sin errores de sintaxis', () => {
    for (const archivo of vistas) {
      const contenido = fs.readFileSync(archivo, 'utf8');
      assert.doesNotThrow(() => {
        ejs.compile(contenido, { filename: archivo });
      }, `Error al compilar ${archivo}`);
    }
  });
});
