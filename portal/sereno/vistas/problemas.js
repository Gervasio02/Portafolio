import { leer } from "../api.js";
import { h } from "../dom.js";
import { cuando, plural } from "../formato.js";
import { accion, aviso, encabezado, glifo, marca, plegable, seccion, vacio } from "../piezas.js";

export function situacion(i, { encargo, atento }) {
  if (i.estado === "ayuda") return ["caida", "caida", "Te necesita"];
  if (i.estado === "comprobando") return ["bien", "en-linea", "Reparado, comprobando"];
  if (i.estado === "encargado" && encargo?.estado === "trabajando") return ["despertando", "despertando", "El agente trabaja en esto"];
  if (i.estado === "encargado") return atento ? ["despertando", "despertando", "Por tomar"] : ["aviso", "aviso", "En cola, sin agente"];
  return ["aviso", "aviso", i.gravedad === 3 ? "Cuando toque" : "Recién detectado"];
}
export const enPalabras = (agente) => (agente.encargo?.estado === "trabajando" ? marca("despertando", "despertando", "Trabajando")
  : agente.atento ? marca("en-linea", "en-linea", "Atento") : marca("aviso", "aviso", "No está conectado"));

async function copiar(texto) {
  try {
    await navigator.clipboard.writeText(texto);
    aviso("Prompt copiado.");
  } catch {
    aviso("No se pudo copiar. Mantén apretado el texto y cópialo a mano.", true);
  }
}

const FINALES = { resuelto: ["bien", "en-linea", "Resuelto"], solo: ["bien", "en-linea", "Se arregló solo"] };

export const problemas = {
  temas: ["problemas", "apps", "azure", "estados", "github", "sitios", "dominios", "revision", "trafico", "visitas", "cloudflare", "hostinger", "enlaces"],
  cargar: (_, uso) => leer("/problemas", { uso }),
  dibujar(d) {
    const { encargo, pasos, prompt, historial, fallas, atento, visto } = d;
    const abiertos = [...d.abiertos].sort((a, b) => (b.estado === "ayuda") - (a.estado === "ayuda"));
    const puede = !encargo && abiertos.length > 0;
    return h("div", null,
      encabezado("Problemas", "Un caso de práctica con una app inventada. Sereno los detecta, el agente de Claude los repara y Sereno comprueba el arreglo.",
        puede && accion("Enviar al agente ahora", "/problemas/enviar", { clase: "boton principal", listo: "Encargo enviado." })),
      h("p", { clase: "situacion" }, h("strong", null, "Agente"), enPalabras(d),
        !atento && h("span", null, visto ? ["Se conectó por última vez ", cuando(visto), ". "] : "", "Abre Claude en el computador para que atienda. Mientras tanto, los problemas quedan en cola.")),

      seccion("Abiertos", null, abiertos.length
        ? h("ul", { clase: "problemas" }, abiertos.map((i) => {
          const [forma, tono, texto] = situacion(i, d);
          return h("li", { clase: `en-${i.estado}` }, h("div", null, h("a", { href: i.destino ?? "#/", "data-k": `i-${i.id}` }, i.titulo), marca(forma, tono, texto)),
            h("p", null, i.detalle), i.estado === "ayuda" && h("p", { clase: "que-hacer" }, h("strong", null, "Qué falta: "), i.resultado),
            h("small", null, "Desde ", cuando(i.abierto)));
        }))
        : h("p", { clase: "nada" }, glifo("bien", "en-linea"), "Ningún problema abierto.")),

      encargo && seccion(`Encargo ${encargo.id}`, encargo.estado === "trabajando" ? "Lo que va haciendo el agente." : "Listo para que el agente lo tome.",
        pasos.length ? h("ol", { clase: "pasos" }, pasos.map((p) => h("li", null, h("span", null, p.texto), cuando(p.momento)))) : h("p", { clase: "frescura" }, "Creado ", cuando(encargo.creado), ".")),

      prompt && seccion("Prompt", `Un solo texto con ${plural(abiertos.length, "problema", "problemas")} y su solución propuesta. El agente lo recibe solo; cópialo si quieres enviarlo tú.`,
        h("p", null, h("button", { type: "button", clase: "boton", "data-k": "copiar", onclick: () => copiar(prompt) }, "Copiar prompt")),
        h("details", { "data-k": "prompt" }, h("summary", null, "Ver el texto"), h("pre", { clase: "orden", tabindex: 0 }, prompt))),

      fallas.length > 0 && seccion("De tu lado", "El agente no puede hacer esto por ti.", h("ul", { clase: "problemas" }, fallas.map((f) => h("li", null,
        h("div", null, h("a", { href: f.destino, "data-k": `f-${f.id}` }, f.titulo)), h("p", null, f.detalle))))),

      plegable("historial", "Cerrados", null, historial.length
        ? h("ul", { clase: "problemas cerrados" }, historial.map((i) => h("li", null, h("div", null, h("strong", null, i.titulo), marca(...(FINALES[i.estado] ?? FINALES.resuelto))), i.estado === "resuelto" && i.resultado && h("p", null, i.resultado), h("small", null, cuando(i.cerrado)))))
        : vacio("Todavía no hay historial", "Aquí queda qué falló, qué se hizo y cuándo.")));
  },
};
