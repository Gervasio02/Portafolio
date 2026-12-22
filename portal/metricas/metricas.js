"use strict";

// Métricas públicas: lee el resumen agregado de labs y lo dibuja con barras HTML.

(() => {
  const registro = window.APPS_PORTAFOLIO;
  const $ = (id) => document.getElementById(id);
  const num = (n) => n.toLocaleString("es-CL");
  const NOMBRES = { "/": "Portada", escritorio: "Escritorio", movil: "Teléfono", tablet: "Tablet", desconocido: "Otro" };
  const nombreApp = (id) => id === "labs" ? "Laboratorios" : Object.values(registro.apps).find((a) => registro.servicioDe(a.salud) === id || a.url.endsWith(`/${id}`))?.nombre || id;

  const barras = (ul, filas, etiqueta, valor, sufijo = "") => {
    ul.replaceChildren();
    if (!filas.length) {
      const li = document.createElement("li");
      li.textContent = "Sin datos todavía.";
      ul.append(li);
      return;
    }
    const max = Math.max(...filas.map(valor));
    for (const f of filas) {
      const li = document.createElement("li");
      const texto = document.createElement("span");
      texto.textContent = etiqueta(f);
      const cifra = document.createElement("strong");
      cifra.textContent = `${num(valor(f))}${sufijo}`;
      const barra = document.createElement("i");
      barra.style.transform = `scaleX(${valor(f) / max})`;
      li.append(texto, cifra, barra);
      ul.append(li);
    }
  };

  fetch(`${registro.api}/api/publico/metricas`, { signal: AbortSignal.timeout ? AbortSignal.timeout(40000) : undefined })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
    .then((d) => {
      $("m-vistas").textContent = num(d.vistas);
      $("m-visitantes").textContent = num(d.visitantes);
      $("m-promedio").textContent = num(Math.round((d.vistas / d.dias) * 10) / 10);
      const max = Math.max(1, ...d.por_dia.map((x) => x.vistas));
      const grafico = $("m-dias");
      grafico.replaceChildren();
      for (const dia of d.por_dia) {
        const col = document.createElement("span");
        col.style.transform = `scaleY(${Math.max(dia.vistas / max, 0.02)})`;
        col.title = `${new Date(`${dia.dia}T12:00:00`).toLocaleDateString("es-CL", { day: "numeric", month: "short" })}: ${dia.vistas} vistas`;
        grafico.append(col);
      }
      barras($("m-paginas"), d.paginas, (p) => NOMBRES[p.ruta] || p.ruta, (p) => p.vistas);
      barras($("m-apps"), d.apps, (a) => nombreApp(a.app), (a) => a.clics);
      barras($("m-dispositivos"), d.dispositivos, (x) => NOMBRES[x.tipo] || x.tipo, (x) => x.porcentaje, " %");
      $("m-estado").textContent = `Datos de los últimos ${d.dias} días.`;
    })
    .catch(() => {
      $("m-estado").textContent = "No pude traer las métricas ahora (el servidor puede estar despertando). Recarga en unos segundos.";
    });
})();
