
const TOPE = 160;
const unaLinea = (texto, n) => {
  const limpio = String(texto ?? "").replace(/\s+/g, " ").trim();
  return limpio.length > n ? `${limpio.slice(0, n - 1).trimEnd()}…` : limpio;
};
const plano = (texto) => texto.split("").map((c) => c.normalize("NFD")[0].toLowerCase()[0]).join("");
const abierta = (p) => !p.decision && !p.sinRechazar;

function deUna(p, titulo) {
  if (p.tipo === "respuesta") return [`Cambia la respuesta a ${titulo}`, `Haz más breve la respuesta a ${titulo}`];
  return [`Ajusta el CV para ${titulo}`, `Acorta la carta de ${titulo}`, `Haz más directa la carta de ${titulo}`, `¿Qué tan bien calzo con ${titulo}?`, `¿Qué me falta para ${titulo}?`];
}

export function sugerencias({ propuestas = [], chat }, sobre = null) {
  const mias = (chat?.mensajes ?? []).filter((m) => m.de === "tu").map((m) => m.texto).reverse();
  const elegida = propuestas.find((p) => p.id === sobre);
  const abiertas = propuestas.filter((p) => abierta(p) && p.aviso.titulo);
  const lista = elegida ? (elegida.tipo === "respuesta"
    ? ["Haz la respuesta más breve", "Propón otro horario: ", "Cambia el tono: más formal"]
    : [elegida.bloqueo && "El dato que falta es: ", "Acorta la carta y menciona mi disponibilidad inmediata", "Ajusta el CV a lo que pide este aviso", "Haz la carta más directa", "¿Qué tan bien calzo con este aviso?", "¿Qué me falta para postular aquí?"]) : [];
  lista.push(
    ...abiertas.filter((p) => p.bloqueo && p !== elegida).map((p) => `El dato que falta para ${unaLinea(p.aviso.titulo, 70)} es: `),
    "¿Qué postulaciones tengo por decidir y qué les falta?", "Busca avisos nuevos con mis criterios", "¿Qué empresas me han respondido?",
    "Muéstrame mis criterios de búsqueda", "Cambia mis criterios: ", "Resume las postulaciones que ya envié",
    ...abiertas.flatMap((p) => deUna(p, unaLinea(p.aviso.titulo, 70))),
    ...mias.filter((t) => t.length <= TOPE && !t.includes("\n")));
  const vistas = new Set();
  const unicas = lista.filter((t) => t && !vistas.has(plano(t.trim())) && vistas.add(plano(t.trim())));
  const recientes = new Set(mias.slice(0, 6).map((t) => plano(t.trim())));
  return [...unicas.filter((t) => !recientes.has(plano(t.trim()))), ...unicas.filter((t) => recientes.has(plano(t.trim())))];
}

export function completar(escrito, lista) {
  if (!escrito) return lista[0] ?? "";
  const frase = escrito.slice(/^[^]*(?:[.!?]\s+|\n\s*)/.exec(escrito)?.[0].length ?? 0);
  for (const parte of new Set([escrito, frase])) {
    if (!parte.trim()) continue;
    const buscada = plano(parte);
    for (const t of lista) {
      const candidata = /^[¿¡]/.test(t) && !/^[¿¡]/.test(parte) ? t.slice(1) : t;
      if (candidata.length > parte.length && plano(candidata).startsWith(buscada)) return candidata.slice(parte.length);
    }
  }
  return "";
}
