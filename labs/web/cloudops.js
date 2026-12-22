import { api, cuenta, entrada, enviar, fecha, h, hacer, milisegundos, numero, tabla } from "./comun.js";

const NOMBRES = {
  portal: "Portafolio", taskflow: "TaskFlow", reservaya: "ReservaYa", tiendanova: "TiendaNova",
  snake: "Snake", interrogatorio: "Interrogatorio", bodeganet: "BodegaNet", flota: "Control de Flota",
};
const nombre = (s) => NOMBRES[s] || s;
const FRIO = 4000;
const clase = (m) => (!m.success ? "mal" : m.latency >= FRIO ? "lento" : "bien");
const describir = (m) => (!m ? "Sin comprobar" : !m.success ? (m.code ? `Error ${m.code}` : "Sin respuesta") : m.latency >= FRIO ? "Despertó recién" : "En línea");
const hace = (iso) => {
  const min = Math.round((Date.now() - new Date(iso)) / 60000);
  return min < 1 ? "hace un momento" : min < 60 ? `hace ${min} min` : min < 1440 ? `hace ${Math.round(min / 60)} h` : fecha(iso);
};

export async function montar(vista) {
  const tablero = h("ul", { class: "tablero", id: "servicios" });
  const resumen = h("p", { id: "resumen", class: "bajada" });
  const historial = h("div");
  const incidentes = h("div", { id: "incidentes" });
  const servicio = h("select", { id: "i-servicio" });
  const descripcion = h("textarea", { id: "i-descripcion", rows: "3", required: true, minlength: "5", maxlength: "1000", placeholder: "Qué viste, desde cuándo y a quién afecta" });
  const abiertas = new Set();

  async function cargar() {
    const [datos, reglas, casos] = await Promise.all([api("cloudops"), api("cloudops/alerts"), api("cloudops/incidents")]);
    const ultimas = datos.summary.map((s) => datos.history.find((m) => m.service === s.service));
    const medidos = ultimas.filter(Boolean);
    const arriba = medidos.filter((m) => m.success).length;
    resumen.textContent = medidos.length
      ? `${arriba === medidos.length ? "Todo responde" : `${cuenta(medidos.length - arriba, "servicio no responde", "servicios no responden")}`}: ${arriba} de ${medidos.length} en línea, ${hace(datos.history[0].checked_at)}.`
      : "Nadie ha comprobado los servicios desde que arrancó este servidor. Haz la primera comprobación.";
    tablero.replaceChildren(...datos.summary.map((s, i) => fila(s, ultimas[i], datos, reglas.find((r) => r.service === s.service))));
    historial.replaceChildren(datos.history.length
      ? h("details", {}, h("summary", {}, `Ver las últimas ${datos.history.length} mediciones`),
        tabla("Historial de mediciones", [{ nombre: "Servicio" }, { nombre: "Cuándo" }, { nombre: "Resultado" }, { nombre: "Tiempo", num: true }],
          datos.history.map((m) => [nombre(m.service), fecha(m.checked_at), describir(m), milisegundos(m.latency)])))
      : "", h("p", { class: "suave chico" }, datos.note, " Las apps se apagan cuando nadie las usa, para no gastar: por eso la primera respuesta puede tardar unos 20 segundos."));
    if (!servicio.children.length) servicio.append(...datos.summary.map((s) => h("option", { value: s.service }, nombre(s.service))));
    incidentes.replaceChildren(...casos.map(incidente));
    if (!casos.length) incidentes.append(h("p", { class: "vacio" }, "No hay incidentes. Registra uno a mano o activa una alerta en cualquier servicio."));
  }

  function fila(s, ultima, datos, regla) {
    const medidas = datos.history.filter((m) => m.service === s.service).slice(0, 25).reverse();
    const pulso = h("div", { class: "pulso", role: "img", "aria-label": medidas.length ? `Últimas ${medidas.length} mediciones: ${medidas.filter((m) => m.success).length} correctas` : "Sin mediciones" },
      medidas.map((m) => {
        const barra = h("i", { class: clase(m), title: `${fecha(m.checked_at)}: ${describir(m)}, ${milisegundos(m.latency)}` });
        // Escala logarítmica: 100 ms y 20 s caben en la misma línea.
        barra.style.height = `${Math.min(100, Math.max(15, 28 * Math.log10(Math.max(10, m.latency)) - 28))}%`;
        return barra;
      }));
    const activa = h("input", { type: "checkbox", checked: !!regla?.enabled });
    const fallos = h("input", { type: "number", min: "1", max: "10", required: true, value: regla?.consecutive_failures ?? 2 });
    const guardar = h("button", {}, "Guardar alerta");
    const detalle = h("details", { open: abiertas.has(s.service) },
      h("summary", {}, regla?.enabled ? `Alerta activa: avisa tras ${cuenta(regla.consecutive_failures, "fallo", "fallos seguidos")}` : "Configurar alerta"),
      h("form", { class: "regla", onsubmit: (e) => {
        e.preventDefault();
        hacer(guardar, "Guardando…", async () => {
          await api(`cloudops/alerts/${encodeURIComponent(s.service)}`, enviar("PUT", { enabled: activa.checked, consecutive_failures: Number(fallos.value) }));
          await cargar();
          return activa.checked ? `Si ${nombre(s.service)} falla ${cuenta(Number(fallos.value), "vez", "veces seguidas")}, se abrirá un incidente.` : `Alerta de ${nombre(s.service)} desactivada.`;
        });
      } }, h("label", { class: "check" }, activa, "Abrir un incidente si falla"), h("label", {}, "Fallos seguidos", fallos), guardar));
    detalle.addEventListener("toggle", () => abiertas[detalle.open ? "add" : "delete"](s.service));
    return h("li", { class: "servicio", "data-servicio": s.service },
      h("h3", {}, nombre(s.service)),
      h("span", { class: `estado ${ultima ? clase(ultima) : ""}` }, describir(ultima)),
      pulso,
      h("span", { class: "suave chico" }, s.sample_count ? `${numero(s.observed_success_percent)} % correcto · mediana ${milisegundos(s.median_latency_ms)}` : "–"),
      detalle);
  }

  function incidente(i) {
    const abierto = !i.resolved_at;
    const minutos = Math.max(1, Math.round((new Date(i.resolved_at || Date.now()) - new Date(i.created_at)) / 60000));
    return h("article", { class: "incidente" },
      h("h3", {}, nombre(i.service), " ", h("span", { class: `estado ${abierto ? "mal" : "bien"}` }, abierto ? "Abierto" : "Resuelto")),
      h("p", {}, i.description),
      h("p", { class: "suave chico" }, `${fecha(i.created_at)} · ${i.source === "alert" ? "lo abrió una alerta" : "registrado a mano"} · ${abierto ? "lleva" : "duró"} ${minutos < 60 ? cuenta(minutos, "minuto", "minutos") : cuenta(Math.round(minutos / 60), "hora", "horas")}`),
      abierto && h("button", { type: "button", onclick: (e) => hacer(e.currentTarget, "Guardando…", async () => {
        await api(`cloudops/incidents/${i.id}/resolve`, { method: "POST" });
        await cargar();
        return "Incidente resuelto.";
      }) }, "Marcar como resuelto"));
  }

  const registrar = h("button", { class: "principal" }, "Registrar incidente");
  vista.append(
    entrada("CloudOps", "Comprueba si las apps de este portafolio responden, cuánto tardan y qué ha fallado.",
      "te enteras de que un sistema se cayó por un tablero y no por el reclamo de un cliente, y queda registro de cuánto duró."),
    h("div", { class: "panel" },
      h("div", { class: "fila" }, h("h2", {}, "Servicios"), h("button", { type: "button", id: "comprobar", class: "principal", onclick: (e) =>
        hacer(e.currentTarget, "Consultando los servicios. Si alguno estaba apagado puede tardar hasta 25 segundos…", async () => {
          try {
            await api("cloudops/check", { method: "POST" });
          } catch (error) {
            await cargar();
            throw error;
          }
          await cargar();
          return "Comprobación terminada.";
        }) }, "Comprobar ahora")),
      resumen, tablero, historial),
    h("section", { class: "dos" },
      h("form", { id: "nuevo-incidente", class: "panel", onsubmit: (e) => {
        e.preventDefault();
        hacer(registrar, "Guardando…", async () => {
          await api("cloudops/incidents", enviar("POST", { service: servicio.value, description: descripcion.value.trim() }));
          descripcion.value = "";
          await cargar();
          return "Incidente registrado.";
        });
      } }, h("h2", {}, "Registrar un incidente"), h("label", {}, "Servicio", servicio), h("br"), h("label", {}, "Qué pasó", descripcion), h("p", {}, registrar)),
      h("div", { class: "panel" }, h("h2", {}, "Incidentes"), h("p", { class: "suave chico" }, "Solo tú ves los tuyos. Las alertas se evalúan cuando compruebas los servicios y no envían correos."), incidentes)));
  await cargar();
}
