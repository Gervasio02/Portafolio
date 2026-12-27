// Prueba la página ya empaquetada y mide cuánto tarda.
// Uso: node imagen/probar.mjs [dirección] [milisegundos en que partió, según Date.now()]
// Falla si algo no responde como debe. Los tiempos se informan; solo se exige el tope de cada cálculo.
import { appendFileSync } from 'node:fs';

const sitio = process.argv[2] ?? 'http://localhost:8080';
const partida = Number(process.argv[3]) || Date.now();
const TOPE = 10_000; // Lo que un visitante espera su turno antes de que la página le pida reintentar.

const lineas = [];
const fallas = [];
const anotar = (que, valor) => {
  lineas.push(`| ${que} | ${valor} |`);
  console.log(`${que}: ${valor}`);
};
const revisar = (bien, que) => {
  if (!bien) fallas.push(que);
};
const segundos = (ms) => `${(ms / 1000).toFixed(2).replace('.', ',')} s`;

// Cada grupo usa su propia dirección para no gastar el límite por minuto de los demás.
const pedir = async (ruta, reenviada = '198.51.100.1') => {
  const inicio = performance.now();
  const respuesta = await fetch(sitio + ruta, { headers: { 'X-Forwarded-For': reenviada } });
  const texto = await respuesta.text();
  return { estado: respuesta.status, ms: performance.now() - inicio, texto, cabeceras: respuesta.headers };
};

let salud;
while (!salud) {
  salud = await pedir('/health').catch(() => null);
  if (!salud) {
    if (Date.now() - partida > 60_000) throw new Error('La página no partió en un minuto.');
    await new Promise((seguir) => setTimeout(seguir, 200));
  }
}
anotar('Desde que parte hasta que responde', segundos(Date.now() - partida));
revisar(salud.estado === 200 && JSON.parse(salud.texto).estado === 'ok', 'La ruta de salud no respondió bien');
revisar(salud.cabeceras.get('access-control-allow-origin') === '*', 'El portal no podría leer la ruta de salud');

for (const ruta of ['/', '/comparar', '/romper?error=arrastre', '/gradual?quien=ambos&falla=fin-de-mes', '/diagnostico', '/bitacora']) {
  const primera = await pedir(ruta);
  revisar(primera.estado === 200, `${ruta} respondió ${primera.estado}`);
  anotar(`Primera visita a \`${ruta.split('?')[0]}\``, segundos(primera.ms));
}

// Lo más lento que permiten los topes: cuota fija a 48 cuotas. Con tasas altas la búsqueda no termina de acercarse.
let peor = 0;
for (const consulta of [
  'cuotas=48&tasa=24',
  'cuotas=48&tasa=120',
  'cuotas=48&tasa=200&decimales=on',
  'cuotas=48&tasa=200&cada=14-dias&base=real-360&inhabil=atrasar',
]) {
  const calculo = await pedir(`/comparar?tipo=cuota-fija&${consulta}`, '198.51.100.2');
  revisar(calculo.estado === 200, `/comparar?${consulta} respondió ${calculo.estado}`);
  peor = Math.max(peor, calculo.ms);
  anotar(`Cuota fija, \`${consulta}\``, segundos(calculo.ms));
}
revisar(peor < TOPE, `Un solo cálculo tarda más que la espera máxima: ${segundos(peor)}`);

// Ocho personas a la vez, cada una con otro crédito normal.
const juntas = await Promise.all(
  Array.from({ length: 8 }, (_, n) => pedir(`/comparar?tipo=cuota-fija&cuotas=24&monto=${(n + 1) * 111_000}`, `198.51.100.${10 + n}`)),
);
revisar(juntas.every((una) => una.estado === 200), `Ocho a la vez: ${juntas.map((una) => una.estado).join(', ')}`);
anotar('Ocho visitantes a la vez, el último', segundos(Math.max(...juntas.map((una) => una.ms))));

// La primera dirección de X-Forwarded-For la puede inventar el visitante: cambiarla no debe saltarse el límite.
const estados = [];
for (let n = 0; n < 41; n++) estados.push((await pedir('/comparar', `203.0.113.${n}, 198.51.100.3`)).estado);
revisar(estados.slice(0, 40).every((estado) => estado === 200), 'El límite se aplicó antes de los 40 cálculos');
revisar(estados[40] === 429, `El cálculo 41 en un minuto respondió ${estados[40]} aunque la dirección real era la misma`);
revisar((await pedir('/comparar', '198.51.100.4')).estado === 200, 'El límite de una persona afectó a otra');
anotar('Límite por minuto', estados[40] === 429 ? 'por dirección real' : 'no funciona');

if (process.env.GITHUB_STEP_SUMMARY)
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### La imagen\n\n| Medida | Resultado |\n| --- | --- |\n${lineas.join('\n')}\n`);
if (fallas.length) {
  console.error(`\nFallas:\n- ${fallas.join('\n- ')}`);
  process.exit(1);
}
