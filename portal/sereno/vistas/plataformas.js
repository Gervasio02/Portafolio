import { enviar, leer } from "../api.js";
import { h } from "../dom.js";
import { cuando, dia, diasHasta, fecha, hora, numero, plural } from "../formato.js";
import { accion, aviso, encabezado, glifo, marca, plegable, seccion } from "../piezas.js";

const NIVELES = { none: ["en-linea", "Funciona"], minor: ["aviso", "Fallas menores"], major: ["caida", "Fallas importantes"], critical: ["caida", "Fuera de servicio"], maintenance: ["nota", "En mantención"] };
const CONEXION = { conectado: ["en-linea", "Conectado"], "sin-conectar": ["sin-datos", "Sin conectar"], error: ["caida", "Con error"], leyendo: ["despertando", "Leyendo"] };
const PROBLEMA = { reconectando: ["despertando", "Reconectando"], perdida: ["caida", "Sin conexión"], clave: ["caida", "Necesita que intervengas"], pausa: ["aviso", "En pausa"] };


function tarjeta({ id, nombre, uso, fuente, nivel, contenido, ayuda }) {
  const [forma, texto] = fuente ? (fuente.estado === "error" && PROBLEMA[fuente.conexion]) || CONEXION[fuente.estado] : ["nota", "Solo estado público"];
  return h("li", { clase: fuente ? "plataforma" : "plataforma publica" },
    h("div", { clase: "cabeza" }, h("h2", null, nombre), marca(forma, forma === "nota" ? "sin-datos" : forma, texto),
      fuente && accion("Comprobar", `/plataformas/${id}/comprobar`, { desactivado: fuente.leyendo, descripcion: `Comprobar ${nombre}`, listo: `Comprobando ${nombre}.` })),
    h("p", { clase: "uso" }, uso),
    fuente?.estado === "error" && h("p", { clase: "frescura" }, glifo("aviso"), h("span", null, fuente.error, fuente.momento ? [" Última lectura buena: ", cuando(fuente.momento), "."] : "")),
    fuente?.estado === "sin-conectar" && h("p", { clase: "frescura" }, h("span", null, fuente.motivo)),
    contenido && h("ul", { clase: "hechos" }, contenido.filter(Boolean).map((c) => h("li", null, c))),
    nivel !== undefined && h("p", { clase: "proveedor" }, "Según el proveedor: ", nivel ? marca(NIVELES[nivel][0], NIVELES[nivel][0] === "nota" ? "sin-datos" : NIVELES[nivel][0], NIVELES[nivel][1]) : "sin datos"),
    ayuda);
}


export const plataformas = {
  temas: ["azure", "github", "hostinger", "cloudflare", "dominios", "proveedores", "sitios", "suscripciones"],
  cargar: async (_, uso) => {
    const datos = leer("/plataformas", { uso });
    const acceso = {};
    return { ...(await datos), ...acceso };
  },
  dibujar(p, { recargar }) {
    const nivel = (id) => p.proveedores.datos?.find((x) => x.id === id)?.nivel ?? null;
    const base = p.azure.bases?.[0];
    const gh = p.github.datos;
    return h("div", null,
      encabezado("Plataformas", "Dónde vive tu trabajo y qué puede leer el panel de cada lugar. Si una conexión se corta, Sereno la recupera solo y avisa en Hoy cuando te necesita."),
      h("ul", { clase: "plataformas" },
        tarjeta({
          id: "azure", nombre: "Azure", uso: "Ejecuta tus apps, guarda sus imágenes y la base de datos.", fuente: p.azure,
          contenido: p.azure.apps !== null && [`${plural(p.azure.apps, "app vigilada", "apps vigiladas")}`,
            base && `PostgreSQL ${base.version}: ${base.estado === "Ready" ? "disponible" : base.estado}, ${base.discoGb} GB, ${plural(base.respaldoDias, "día", "días")} de respaldo`,
            p.azure.antiguos.length > 0 && `${plural(p.azure.antiguos.length, "app antigua sin uso", "apps antiguas sin uso")}: ${p.azure.antiguos.join(", ")}`],
        }),
        tarjeta({
          id: "github", nombre: "GitHub", uso: "Código, pruebas, portada en GitHub Pages y pull requests.", fuente: p.github, nivel: nivel("github"),
          contenido: gh && [`Repositorio ${gh.repo}`, gh.cupo && `${gh.modo === "con token" ? "Con token" : "Sin clave"}: quedan ${numero(gh.cupo.quedan)} de ${numero(gh.cupo.limite)} consultas hasta las ${hora(gh.cupo.renueva)}`],
        }),
        tarjeta({
          id: "hostinger", nombre: "Hostinger", uso: "Registro y DNS de tus dominios.", fuente: p.hostinger, nivel: nivel("hostinger"),
          contenido: [...(p.hostinger.datos?.dominios.map((d) => `${d.nombre}: ${d.estado}${d.vence ? `, vence el ${fecha(d.vence)}` : ""}`) ?? []),
            ...(p.hostinger.datos ? [] : p.dominios.datos?.filter((d) => d.vence).map((d) => `${d.dominio}: vence en ${plural(diasHasta(d.vence), "día", "días")}`) ?? [])],
        }),
        tarjeta({
          id: "cloudflare", nombre: "Cloudflare", uso: "Verificación contra bots (Turnstile).", fuente: p.cloudflare, nivel: nivel("cloudflare"),
          contenido: p.cloudflare.datos && [p.cloudflare.datos.zonas.length ? `Zonas: ${p.cloudflare.datos.zonas.map((z) => z.nombre).join(", ")}` : "La clave funciona, pero no ve ninguna zona",
            p.cloudflare.datos.tuneles.length > 0 && `Túneles: ${p.cloudflare.datos.tuneles.map((t) => `${t.nombre} (${t.estado})`).join(", ")}`],
        }),
        tarjeta({
          id: "suscripciones", nombre: "Suscripciones", uso: "Los clientes de tus apps de Windows. Viven en Laboratorios: comprobar la despierta.", fuente: p.suscripciones,
          contenido: p.suscripciones.equipos !== null && [plural(p.suscripciones.equipos, "equipo registrado", "equipos registrados"), p.suscripciones.momento && ["Última lectura ", cuando(p.suscripciones.momento)]],
        }),
        tarjeta({ nombre: "Claude", uso: "Claude Code y sus agentes. Tu actividad está en Agentes.", nivel: nivel("claude") }),
        tarjeta({ nombre: "OpenAI", uso: "Codex. Tu actividad está en Agentes.", nivel: nivel("openai") }),
        tarjeta({ nombre: "Groq", uso: "Respaldo del asistente del portafolio cuando la red propia no sabe.", nivel: nivel("groq") })),
      plegable("propuesto", "Propuesto, sin activar", "Estas acciones cambiarían algo en tus cuentas. El panel no sabe hacerlas; quedan aquí para decidirlas.",
        h("ul", { clase: "propuestas" },
          h("li", null, h("strong", null, "Volver a publicar"), h("span", null, "Ejecutaría su flujo en GitHub Actions.")),
          h("li", null, h("strong", null, "Retirar las apps antiguas de Azure"), h("span", null, "Conviene confirmar antes que nadie las use.")))));
  },
};
