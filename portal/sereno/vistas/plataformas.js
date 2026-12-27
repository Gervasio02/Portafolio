import { h } from "../dom.js";
import { duracion, hora, plural } from "../formato.js";
import { encabezado, glifo, marca } from "../piezas.js";
import { fechaDe, medirAhora, NOTA, rotulo, salida } from "../real.js";
import { foto } from "../vivo.js";

const SIN = ["nota", "sin-datos", "No se mide desde aquí"];
const tarjeta = (nombre, uso, [forma, tono, texto], ...hechos) => h("li", { clase: "plataforma" },
  h("div", { clase: "cabeza" }, h("h2", null, nombre), marca(forma, tono, texto)), h("p", { clase: "uso" }, uso), hechos.some(Boolean) && h("ul", { clase: "hechos" }, hechos.filter(Boolean).map((c) => h("li", null, c))));

export const plataformas = {
  temas: ["vivo"],
  cargar: async () => foto(),
  dibujar({ apps, sitio, novedades, historial, enLinea }) {
    const bien = apps.filter((a) => a.estado === "en-linea");
    const esperando = apps.filter((a) => a.estado === "comprobando").length;
    const labs = apps.find((a) => a.id === "labs");
    const ultima = Math.max(...apps.map((a) => a.momento ?? 0));
    const deLabs = labs.estado === "en-linea" ? ["en-linea", "en-linea", "Responde"] : labs.estado === "comprobando" ? ["comprobando", "comprobando", "Comprobando"] : ["aviso", "aviso", "Su app no responde"];
    const portada = sitio.portada;
    const nota = novedades.notas[0];
    const hay = (ruta) => sitio.rutas.includes(ruta);
    return h("div", null,
      encabezado("Plataformas", "Dónde vive el portafolio y qué se puede comprobar de cada lugar sin permisos especiales.", medirAhora("boton")),
      h("p", { clase: "frescura" }, rotulo("Estado real", true), h("span", null, `${!enLinea ? "Sin conexión: no se puede medir." : ultima ? `Medido a las ${hora(ultima)}.` : "Primera medición en curso."} ${NOTA}`)),
      h("ul", { clase: "plataformas" },
        tarjeta("Azure", "Ejecuta las apps. Se duermen a los 5 minutos sin visitas y despiertan con la siguiente.",
          bien.length === apps.length ? ["en-linea", "en-linea", "Responde"] : bien.length || esperando ? ["comprobando", "comprobando", `${bien.length} de ${apps.length} responden`] : ["sin-datos", "sin-datos", "No se pudo medir"],
          h("a", { href: "#/apps" }, `${bien.length} de ${apps.length} apps encendidas ahora`)),
        tarjeta("GitHub Pages", "Sirve la portada y las páginas. No se duerme.", portada ? (portada.bien ? ["en-linea", "en-linea", "Responde"] : ["caida", "caida", `Error ${portada.estado}`]) : sitio.estado === "leyendo" ? ["comprobando", "comprobando", "Comprobando"] : ["sin-datos", "sin-datos", "No se pudo medir"],
          portada?.bien && `Portada en ${duracion(portada.ms)}, medida a las ${hora(portada.momento)}`, sitio.rutas.length > 0 && h("a", { href: "#/portafolio" }, `${plural(sitio.rutas.length, "página", "páginas")} en el mapa del sitio`)),
        tarjeta("GitHub Actions", "Prueba cada cambio y, si pasa, lo publica.", nota ? ["nota", "sin-datos", "Se ve por lo publicado"] : SIN, nota && `Último cambio publicado el ${fechaDe(nota.fecha)}: ${nota.titulo}`),
        tarjeta("Dominio y certificado", "La dirección del portafolio y su conexión cifrada.", location.protocol === "https:" ? ["bien", "en-linea", "Certificado válido"] : SIN, "El vencimiento no se puede leer desde un navegador."),
        tarjeta("Base de datos", "PostgreSQL. Guarda los datos de cinco de las apps.", SIN),
        tarjeta("Asistente", "El chat del portafolio. Su red neuronal corre en tu navegador.", SIN, hay("asistente/") && salida("asistente/", "Ver cómo está hecho")),
        tarjeta("Formulario de contacto", "Los mensajes de la portada los recibe Laboratorios.", deLabs),
        tarjeta("DataLab, DocFlow y CloudOps", "Tres herramientas que comparten una sola app, Laboratorios.", deLabs, h("a", { href: "#/apps/labs" }, "Ver Laboratorios")),
        tarjeta("Servidor de suscripciones", "Decide hasta cuándo funciona cada copia de mis programas de Windows y firma su permiso.", SIN, h("a", { href: "#/suscripciones" }, "Ver cómo se administran, con clientes inventados")),
        tarjeta("Descarga de Caja", "El programa de Windows se baja desde GitHub.", SIN, hay("casos/caja/") && salida("casos/caja/", "Ver la ficha y descargarlo")),
        tarjeta("Historial de respuestas", "Laboratorios guarda 30 días de mediciones de visitantes, sin datos personales.", historial.estado === "listo" ? ["en-linea", "en-linea", "Responde"] : historial.estado === "leyendo" ? ["comprobando", "comprobando", "Comprobando"] : ["sin-datos", "sin-datos", "No se pudo leer"], historial.momento && `Leído a las ${hora(historial.momento)}`, hay("estado/") && salida("estado/", "Ver la página de estado"))),
      h("p", { clase: "frescura" }, glifo("nota", "sin-datos"), h("span", null, "El Sereno real se conecta a cada plataforma y avisa si una conexión se corta.")));
  },
};
