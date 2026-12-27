// CloudOps: el libro de turno. A la izquierda la ronda por los puestos; a la
// derecha las novedades, con hora, quién anotó y cómo se cerró.
import { api, copiar, cuenta, enviar, fecha, h, hacer, milisegundos, numero, tabla } from "./comun.js";
import { crearGuia } from "./guia.js";

const NOMBRES = {
  portal: "Portafolio", taskflow: "TaskFlow", reservaya: "ReservaYa", tiendanova: "TiendaNova",
  snake: "Snake", interrogatorio: "Interrogatorio", bodeganet: "BodegaNet", flota: "Rentacar",
  modernizador: "Modernizador",
};
const nombre = (s) => NOMBRES[s] || s;
const FRIO = 4000;
const clase = (m) => (!m.success ? "mal" : m.latency >= FRIO ? "lento" : "bien");
const describir = (m) => (!m ? "Sin revisar" : !m.success ? "No responde" : m.latency >= FRIO ? "Partió lento" : "Sin novedad");
const hora = (iso) => new Date(iso).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", hour12: false });
const hoy = (iso) => new Date(iso).toDateString() === new Date().toDateString();
const cuando = (iso) => (hoy(iso) ? `las ${hora(iso)}` : `el ${new Date(iso).toLocaleDateString("es-CL", { day: "numeric", month: "long" })} a las ${hora(iso)}`);
const duracion = (desde, hasta) => {
  const min = Math.max(1, Math.round((new Date(hasta || Date.now()) - new Date(desde)) / 60000));
  return min < 60 ? cuenta(min, "minuto", "minutos") : cuenta(Math.round(min / 60), "hora", "horas");
};

export async function montar(vista) {
  const titulo = h("h1", { id: "resumen" });
  const bajada = h("p", { class: "bajada" });
  const sitioGuia = h("div");
  const puestos = h("ol", { class: "puestos", id: "servicios" });
  const historial = h("div");
  const novedades = h("div", { id: "incidentes" });
  const entrega = h("p", { id: "entrega" });
  const servicio = h("select", { id: "i-servicio" });
  const descripcion = h("textarea", { id: "i-descripcion", rows: "2", required: true, minlength: "5", maxlength: "1000", placeholder: "Qué viste, desde cuándo y a quién afecta" });
  const desplegados = new Set();
  let casos = [];

  const guia = crearGuia({
    clave: "cloudops",
    nombre: "Guía de CloudOps",
    sitio: sitioGuia,
    lista: true,
    oferta: { titulo: "¿Primera vez de turno?", texto: "Estas son las consignas del puesto: haces una ronda, dejas un aviso, anotas una novedad y entregas el libro. Son cinco pasos." },
    final: "Hiciste un turno completo. Quien reciba el libro sabe qué pasó sin tener que llamarte.",
    pasos: [
      { titulo: "Haz la ronda", hacer: "Presiona «Hacer la ronda». Puede tardar unos 25 segundos si alguna app estaba apagada.", porque: "Es mejor encontrar la caída en la ronda que enterarse por el reclamo de un cliente.", al: "ronda", ancla: "#comprobar", junto: ".libro" },
      { titulo: "Deja un aviso en un puesto", hacer: "Abre «Dejar aviso» en cualquier app, marca la casilla y guarda.", porque: "Un fallo suelto puede ser casualidad. Dos seguidos ya merecen quedar escritos.", al: "aviso", ancla: ".puesto summary", junto: ".libro" },
      { titulo: "Anota una novedad", hacer: "Elige el puesto, escribe qué viste y presiona «Anotar».", porque: "Lo que no se escribe se pierde en el cambio de turno.", al: "anotada", ancla: "#nuevo-incidente", junto: "#novedades" },
      { titulo: "Cierra la novedad", hacer: "Presiona «Cerrar novedad» cuando el problema esté resuelto.", porque: "La hora de cierre dice cuánto duró de verdad.", al: "cerrada", ancla: "#incidentes .cerrar", junto: "#novedades", falta: "No queda ninguna novedad abierta. Anota otra o salta este paso." },
      { titulo: "Entrega el turno", hacer: "Presiona «Copiar entrega».", porque: "Es el resumen que necesita la persona que viene, en dos líneas.", al: "entregada", ancla: "#copiar-entrega", junto: "#entregar" },
    ],
  });

  async function cargar() {
    const [datos, reglas, lista] = await Promise.all([api("cloudops"), api("cloudops/alerts"), api("cloudops/incidents")]);
    casos = lista;
    const filas = datos.summary.map((s) => {
      const medidas = datos.history.filter((m) => m.service === s.service);
      const ultima = medidas[0];
      // Racha: desde cuándo está como está, según las rondas guardadas.
      let racha = 0;
      while (racha < medidas.length && medidas[racha].success === ultima.success) racha += 1;
      return { s, medidas, ultima, desde: racha ? medidas[racha - 1].checked_at : null, racha, regla: reglas.find((r) => r.service === s.service) };
    });
    const medidos = filas.filter((f) => f.ultima);
    const caidos = medidos.filter((f) => !f.ultima.success);
    const abiertas = casos.filter((c) => !c.resolved_at);
    titulo.className = caidos.length ? "mal" : "";
    titulo.textContent = !medidos.length ? "El libro está en blanco"
      : !caidos.length ? `Sin novedad en ${medidos.length === filas.length ? `los ${medidos.length} puestos` : `${medidos.length} de ${filas.length} puestos`}`
        : caidos.length === 1 ? `${nombre(caidos[0].s.service)} no responde` : `${caidos.length} apps no responden`;
    bajada.textContent = !medidos.length ? "Nadie ha hecho la ronda desde que se abrió este libro. Haz la primera."
      : `Última ronda a ${cuando(datos.history[0].checked_at)}.${caidos.length ? ` ${caidos.map((f) => `${nombre(f.s.service)}, desde ${cuando(f.desde)}`).join(". ")}.` : ""}`;
    puestos.replaceChildren(...filas.map(puesto));
    historial.replaceChildren(datos.history.length
      ? h("details", {}, h("summary", {}, `Ver las últimas ${datos.history.length} revisiones`),
        tabla("Historial de revisiones", [{ nombre: "Puesto" }, { nombre: "Cuándo" }, { nombre: "Resultado" }, { nombre: "Tardó", num: true }],
          datos.history.map((m) => [nombre(m.service), fecha(m.checked_at), `${describir(m)}${!m.success && m.code ? ` (error ${m.code})` : ""}`, milisegundos(m.latency)])))
      : "", h("p", { class: "chico" }, datos.note, " Las apps se apagan cuando nadie las usa, para no gastar: por eso alguna parte lento, cerca de 20 segundos."));
    if (!servicio.children.length) servicio.append(...datos.summary.map((s) => h("option", { value: s.service }, nombre(s.service))));
    novedades.replaceChildren(...casos.map(novedad));
    if (!casos.length) novedades.append(h("p", { class: "nada" }, "Todavía no hay nada anotado en este turno."));
    entrega.textContent = [
      !medidos.length ? "No se ha hecho la ronda." : caidos.length ? `No responden: ${caidos.map((f) => `${nombre(f.s.service)} (desde ${cuando(f.desde)})`).join(", ")}.` : `Responden ${medidos.length} de ${filas.length} apps.`,
      abiertas.length ? `Quedan abiertas: ${abiertas.map((c) => `${nombre(c.service)}, ${c.description.replace(/\.+$/, "")}`).join("; ")}.` : "No quedan novedades abiertas.",
    ].join(" ");
    guia.colocar();
  }

  function puesto({ s, medidas, ultima, desde, racha, regla }) {
    const serie = medidas.slice(0, 25).reverse();
    const marcas = h("div", { class: "marcas", role: "img", "aria-label": serie.length ? `Últimas ${serie.length} rondas: ${serie.filter((m) => m.success).length} con respuesta` : "Sin rondas" },
      serie.map((m) => h("i", { class: clase(m), title: `${fecha(m.checked_at)}: ${describir(m)}, ${milisegundos(m.latency)}` })));
    const activa = h("input", { type: "checkbox", checked: !!regla?.enabled });
    const fallos = h("input", { type: "number", min: "1", max: "10", required: true, value: regla?.consecutive_failures ?? 2 });
    const guardar = h("button", {}, "Guardar aviso");
    const detalle = h("details", { open: desplegados.has(s.service) },
      h("summary", {}, regla?.enabled ? `Aviso puesto: se anota tras ${cuenta(regla.consecutive_failures, "fallo", "fallos seguidos")}` : "Dejar aviso"),
      h("form", { class: "regla", onsubmit: (e) => {
        e.preventDefault();
        hacer(guardar, "Guardando…", async () => {
          await api(`cloudops/alerts/${encodeURIComponent(s.service)}`, enviar("PUT", { enabled: activa.checked, consecutive_failures: Number(fallos.value) }));
          await cargar();
          if (activa.checked) guia.hecho("aviso");
          return activa.checked ? `Si ${nombre(s.service)} falla ${cuenta(Number(fallos.value), "vez", "veces seguidas")}, la próxima ronda lo anota sola.` : `Quité el aviso de ${nombre(s.service)}.`;
        });
      } }, h("label", { class: "check" }, activa, "Anotar una novedad si falla"), h("label", {}, "Fallos seguidos", fallos), guardar));
    detalle.addEventListener("toggle", () => desplegados[detalle.open ? "add" : "delete"](s.service));
    return h("li", { class: `puesto ${ultima ? clase(ultima) : "sin-ronda"}`, "data-servicio": s.service },
      h("h3", {}, nombre(s.service)),
      h("strong", { class: "estado" }, describir(ultima)),
      h("p", { class: "desde" }, !ultima ? "Falta la primera ronda" : !ultima.success
        ? `Desde ${cuando(desde)}, ${cuenta(racha, "ronda", "rondas seguidas")}${ultima.code ? `, error ${ultima.code}` : ""}`
        : `Tardó ${milisegundos(ultima.latency)}. Responde el ${numero(Math.round(s.observed_success_percent))} % de las veces`),
      marcas, detalle);
  }

  function novedad(i) {
    const abierta = !i.resolved_at;
    return h("article", { class: `incidente ${abierta ? "abierta" : "cerrada"}` },
      h("time", { datetime: i.created_at }, hora(i.created_at), !hoy(i.created_at) && h("small", {}, new Date(i.created_at).toLocaleDateString("es-CL", { day: "numeric", month: "short" }))),
      h("div", {},
        h("h3", {}, nombre(i.service)),
        h("p", {}, i.description),
        h("p", { class: "firma" }, `${i.source === "alert" ? "Lo anotó el aviso automático." : "Lo anotaste tú."} ${abierta ? `Abierta, lleva ${duracion(i.created_at)}.` : `Cerrada a ${cuando(i.resolved_at)}, duró ${duracion(i.created_at, i.resolved_at)}.`}`),
        abierta && h("button", { type: "button", class: "cerrar", onclick: (e) => hacer(e.currentTarget, "Guardando…", async () => {
          await api(`cloudops/incidents/${i.id}/resolve`, { method: "POST" });
          await cargar();
          guia.hecho("cerrada");
          return "Novedad cerrada.";
        }) }, "Cerrar novedad")));
  }

  const registrar = h("button", { class: "principal" }, "Anotar");
  vista.append(
    h("div", { class: "encabezado" },
      h("p", { class: "fecha-libro" }, `Libro de turno, ${new Date().toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}`),
      titulo, bajada,
      h("button", { type: "button", id: "comprobar", class: "principal", onclick: (e) =>
        hacer(e.currentTarget, "Pasando por cada app. Si alguna estaba apagada puede tardar hasta 25 segundos…", async () => {
          try {
            await api("cloudops/check", { method: "POST" });
          } catch (error) {
            await cargar();
            // Otra persona acaba de hacer la ronda: el resultado es el mismo.
            if (error.estado === 429) guia.hecho("ronda");
            throw error;
          }
          await cargar();
          guia.hecho("ronda");
          return "Ronda terminada.";
        }) }, "Hacer la ronda")),
    sitioGuia,
    h("div", { class: "libro" },
      h("section", { class: "pagina", id: "ronda" }, h("h2", {}, "Ronda por los puestos"), puestos, historial),
      h("section", { class: "pagina", id: "novedades-pagina" },
        h("h2", {}, "Novedades del turno"),
        h("div", { id: "novedades" },
          h("form", { id: "nuevo-incidente", onsubmit: (e) => {
            e.preventDefault();
            hacer(registrar, "Guardando…", async () => {
              await api("cloudops/incidents", enviar("POST", { service: servicio.value, description: descripcion.value.trim() }));
              descripcion.value = "";
              await cargar();
              guia.hecho("anotada");
              return "Novedad anotada.";
            });
          } }, h("label", {}, "Puesto", servicio), h("label", {}, "Qué pasó", descripcion), registrar),
          novedades),
        h("div", { id: "entregar" }, h("h2", {}, "Entrega de turno"), entrega,
          h("button", { type: "button", id: "copiar-entrega", onclick: (e) => hacer(e.currentTarget, "", async () => {
            try {
              await copiar(entrega.textContent);
            } finally {
              guia.hecho("entregada");
            }
            return "Entrega copiada. Pégala en el chat o el correo del equipo.";
          }) }, "Copiar entrega")),
        h("p", { class: "chico" }, "Solo tú ves tus novedades. Los avisos se revisan en cada ronda y no envían correos."))));
  await cargar();
}
