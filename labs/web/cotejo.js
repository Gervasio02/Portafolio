// Compara la planilla recibida con la que devolvió el servidor y dice, celda
// por celda, qué se arregló y qué queda por mirar. No cambia ningún dato: el
// resultado siempre es el del servidor.

const NUMEROS = {
  simple: /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d{1,3})?$/,
  "es-CL": /^[+-]?(\d{1,3}(\.\d{3})+|\d+)(,\d+)?$/,
  "en-US": /^[+-]?(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/,
};
const FECHAS = {
  "día-mes-año": /^(\d{1,2})-(\d{1,2})-(\d{4})$/,
  "día/mes/año": /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/,
  "año-mes-día": /^(\d{4})-(\d{1,2})-(\d{1,2})$/,
};
export const TIPOS = {
  repetida: ["Filas repetidas", "fila repetida", "filas repetidas"],
  vacia: ["Filas vacías", "fila vacía", "filas vacías"],
  incompleta: ["Filas incompletas", "fila incompleta", "filas incompletas"],
  espacios: ["Espacios de más", "celda con espacios de más", "celdas con espacios de más"],
  hueco: ["Celdas vacías", "celda vacía", "celdas vacías"],
  texto: ["No es un número", "monto que no es un número", "montos que no son números"],
  rut: ["RUT que no calza", "RUT que no calza", "RUT que no calzan"],
  fecha: ["Fecha distinta", "fecha escrita de otra forma", "fechas escritas de otra forma"],
};
export const QUITADAS = ["repetida", "vacia", "incompleta"];

export function digito(cuerpo) {
  let suma = 0;
  [...cuerpo].reverse().forEach((d, i) => (suma += Number(d) * (2 + (i % 6))));
  const resto = 11 - (suma % 11);
  return resto === 11 ? "0" : resto === 10 ? "K" : String(resto);
}
/** Letra de la columna como en una planilla: 0 → A, 26 → AA. */
export const letra = (i) => (i >= 26 ? letra(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));

function reglasDeColumna(nombre, i, datos) {
  const perfil = datos.profile[i];
  const valores = datos.rows.map((f) => f[i]).filter(Boolean);
  const numerica = perfil.numeric_count > 0 && perfil.numeric_count >= valores.length / 2;
  const patron = NUMEROS[perfil.format] || NUMEROS.simple;
  const usos = Object.entries(FECHAS).map(([forma, exp]) => [forma, valores.filter((v) => exp.test(v)).length]).sort((a, b) => b[1] - a[1]);
  const conFecha = usos.reduce((s, [, n]) => s + n, 0);
  const formaFecha = conFecha && conFecha >= valores.length / 2 ? usos[0][0] : null;
  const esRut = /(^|[^a-z])rut([^a-z]|$)/i.test(nombre);
  return (valor) => {
    if (!valor) return ["hueco", `Esta celda de «${nombre}» venía vacía. No invento el dato: pregúntalo a quien mandó la planilla.`];
    if (numerica && !patron.test(perfil.format === "simple" ? valor : valor.replace(/[$ ]/g, ""))) {
      return ["texto", `«${valor}» no es un número. Lo dejé escrito, pero queda fuera de las sumas de «${nombre}» hasta que alguien lo confirme.`];
    }
    if (esRut) {
      const m = /^(\d{1,8})-([\dkK])$/.exec(valor.replace(/\./g, ""));
      if (!m) return ["rut", `«${valor}» no tiene la forma de un RUT (12.345.678-9). No lo cambié.`];
      if (digito(m[1]) !== m[2].toUpperCase()) return ["rut", `El RUT ${valor} no calza: su dígito verificador debería ser ${digito(m[1])}. Puede haber un número mal tecleado, así que no lo cambié.`];
    }
    if (formaFecha && !FECHAS[formaFecha].test(valor)) return ["fecha", `«${valor}» está escrita distinto: el resto de «${nombre}» usa ${formaFecha}. No la cambié, porque un día y un mes invertidos no se notan.`];
    return null;
  };
}

/**
 * Devuelve una fila por cada fila recibida:
 * { n, celdas, quitada, motivo, salida, nSalida, marcas: { columna: [tipo, texto] } }
 */
export function cotejar(datos) {
  const reglas = datos.headers.map((nombre, i) => reglasDeColumna(nombre, i, datos));
  const vistas = new Map();
  let j = 0;
  return datos.source.map((celdas, i) => {
    const n = i + 2;
    const limpia = celdas.map((c) => c.trim());
    const clave = JSON.stringify(limpia);
    const fila = { n, celdas, marcas: {} };
    if (!limpia.some(Boolean)) return { ...fila, quitada: "vacia", motivo: `La fila ${n} venía completamente vacía. La quité: solo estorba al contar.` };
    if (vistas.has(clave)) {
      const primera = vistas.get(clave);
      return { ...fila, quitada: "repetida", igual: primera, motivo: `La fila ${n} es igual a la fila ${primera}. La quité: esa venta se habría sumado dos veces.` };
    }
    vistas.set(clave, n);
    if (JSON.stringify(datos.rows[j]) !== clave) return { ...fila, quitada: "incompleta", motivo: `A la fila ${n} le falta algún dato y pediste quitar las incompletas.` };
    const salida = datos.rows[j++];
    const marcas = {};
    salida.forEach((v, k) => {
      const problema = reglas[k](v);
      if (problema) marcas[k] = problema;
      else if (celdas[k] !== v) marcas[k] = ["espacios", `Traía espacios de más alrededor de «${v}». Los quité: con ellos, la planilla lo cuenta como si fuera otro nombre.`];
    });
    return { ...fila, salida, nSalida: j + 1, marcas };
  });
}

export function contar(filas) {
  const total = Object.fromEntries(Object.keys(TIPOS).map((t) => [t, 0]));
  for (const f of filas) {
    if (f.quitada) total[f.quitada] += 1;
    for (const [tipo] of Object.values(f.marcas)) total[tipo] += 1;
  }
  return total;
}
