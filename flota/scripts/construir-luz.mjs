// Arma public/js/luz.js: destello dorado (src/luz.mjs) + efectos de temporada (src/temporada/*.mjs)
// en un solo paquete con Three.js, para no descargarlo dos veces.
//
// esbuild y three no son dependencias del servidor. Instálalos en una carpeta aparte y apúntala:
//   npm install --prefix <carpeta> esbuild@0.25.10 three@0.180.0
//   $env:HERRAMIENTAS="<carpeta>\node_modules"; node scripts/construir-luz.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('..', import.meta.url));
const modulos = process.env.HERRAMIENTAS;
if (!modulos) { console.error('Falta HERRAMIENTAS: carpeta node_modules con esbuild y three.'); process.exit(1); }
const esbuild = createRequire(modulos + '/')('esbuild');
const salida = raiz + 'public/js/luz.js';

await esbuild.build({
  entryPoints: [raiz + 'src/luz.mjs'], bundle: true, minify: true, format: 'iife', target: 'es2020',
  nodePaths: [modulos], outfile: salida, legalComments: 'none'
});
const b = readFileSync(salida);
console.log(`luz.js: ${(b.length / 1024).toFixed(1)} KB, ${(gzipSync(b).length / 1024).toFixed(1)} KB con gzip`);
