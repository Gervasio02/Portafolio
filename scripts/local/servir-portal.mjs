// Sirve portal/ en este computador para revisarlo junto con las apps locales.
// Uso, desde la raíz: node scripts/local/servir-portal.mjs [puerto]
//
// No cambia ningún archivo: al vuelo reemplaza las direcciones de Azure por
// las apps que corren aquí (ver PUERTOS), ajusta la CSP para permitirlas y
// desactiva la caché, para ver cada cambio al recargar. Solo escucha en
// 127.0.0.1. Con --azure deja los enlaces a las apps publicadas.
//
// labs solo acepta el contacto, el historial y el panel desde gervasio.sbs:
// para probarlos aquí, inícialo con PANEL_ORIGENES=http://localhost:8080.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const PUERTOS = {
  taskflow: 4101,
  reservaya: 4102,
  tiendanova: 4103,
  snake: 4104,
  interrogatorio: 4105,
  bodeganet: 4106,
  flota: 4107,
  labs: 4108,
  modernizador: 4109,
};

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../portal");
const argumentos = process.argv.slice(2);
const conAzure = argumentos.includes("--azure");
const puerto = Number(argumentos.find((a) => /^\d+$/.test(a)) || 8080);
const DOMINIO = "purpleocean-4aad06ee.chilecentral.azurecontainerapps.io";

const TIPOS = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".xml": "application/xml",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".pdf": "application/pdf",
};

const locales = Object.values(PUERTOS).map((p) => `http://localhost:${p}`).join(" ");

export function adaptar(texto, extension) {
  let salida = texto;
  for (const [app, p] of Object.entries(PUERTOS)) {
    salida = salida.replaceAll(`https://${app}-gervasio-std.${DOMINIO}`, `http://localhost:${p}`);
  }
  if (extension === ".html") {
    salida = salida
      .replaceAll("https://*.azurecontainerapps.io", locales)
      .replaceAll("; upgrade-insecure-requests", "");
  }
  if (extension === ".js") {
    // apps.js arma las direcciones por nombre: se cambia esa única función.
    salida = salida.replace(
      `\`https://\${nombre}-gervasio-std.${DOMINIO}\``,
      `\`http://localhost:\${${JSON.stringify(PUERTOS)}[nombre]}\``,
    );
    salida = salida.replace(
      'const servicioDe = (salud) => new URL(salud).hostname.split("-gervasio")[0];',
      `const servicioDe = (salud) => Object.entries(${JSON.stringify(PUERTOS)}).find(([, p]) => String(p) === new URL(salud).port)?.[0];`,
    );
  }
  return salida;
}

const servidor = createServer(async (pedido, respuesta) => {
  const enviar = (codigo, cuerpo, tipo, extra = {}) => {
    respuesta.writeHead(codigo, { "Content-Type": tipo, "Cache-Control": "no-store", ...extra });
    respuesta.end(pedido.method === "HEAD" ? undefined : cuerpo);
  };
  try {
    if (!["GET", "HEAD"].includes(pedido.method)) return enviar(405, "Método no permitido", TIPOS[".txt"]);
    const url = new URL(pedido.url, "http://localhost");
    let archivo = path.join(raiz, decodeURIComponent(url.pathname));
    if (archivo !== raiz && !archivo.startsWith(raiz + path.sep)) return enviar(403, "Fuera del portal", TIPOS[".txt"]);
    const datos = await stat(archivo).catch(() => null);
    if (datos?.isDirectory()) {
      if (!url.pathname.endsWith("/")) return enviar(301, "", TIPOS[".txt"], { Location: `${url.pathname}/${url.search}` });
      archivo = path.join(archivo, "index.html");
    }
    const extension = path.extname(archivo).toLowerCase();
    let cuerpo = await readFile(archivo).catch(() => null);
    let codigo = 200;
    if (!cuerpo) {
      codigo = 404;
      cuerpo = await readFile(path.join(raiz, "404.html"));
    }
    const esTexto = codigo === 404 || [".html", ".js", ".json"].includes(extension);
    if (esTexto && !conAzure) cuerpo = adaptar(cuerpo.toString("utf8"), codigo === 404 ? ".html" : extension);
    enviar(codigo, cuerpo, codigo === 404 ? TIPOS[".html"] : TIPOS[extension] || "application/octet-stream");
  } catch {
    enviar(400, "Solicitud no válida", TIPOS[".txt"]);
  }
});

servidor.listen(puerto, "127.0.0.1", () => {
  console.log(`Portafolio en http://localhost:${puerto} · apps ${conAzure ? "en Azure" : "locales (4101 a 4108)"}`);
});
