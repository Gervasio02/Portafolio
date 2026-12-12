"use strict";

// Lista de novedades (generada por scripts/novedades.py) con filtro por área.

(() => {
  const lista = document.getElementById("lista");
  const filtros = document.getElementById("filtros");
  const fecha = (iso) => new Date(iso).toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric" });

  fetch("novedades.json", { cache: "no-cache" })
    .then((r) => r.json())
    .then(({ notas }) => {
      const areas = ["Todo", ...new Set(notas.flatMap((n) => n.areas))];
      let actual = "Todo";
      const pintar = () => {
        lista.replaceChildren();
        for (const n of notas.filter((x) => actual === "Todo" || x.areas.includes(actual))) {
          const li = document.createElement("li");
          const meta = document.createElement("p");
          meta.className = "novedad-meta";
          meta.textContent = `${fecha(n.fecha)} · ${n.areas.join(", ")}`;
          const titulo = document.createElement("h2");
          titulo.textContent = n.titulo;
          const enlace = document.createElement("a");
          enlace.href = n.enlace;
          enlace.target = "_blank";
          enlace.rel = "noopener noreferrer";
          enlace.textContent = `Ver el pull request #${n.numero}`;
          li.append(meta, titulo, enlace);
          lista.append(li);
        }
      };
      for (const area of areas) {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = area === "Todo" ? `Todo (${notas.length})` : `${area} (${notas.filter((n) => n.areas.includes(area)).length})`;
        b.setAttribute("aria-pressed", String(area === actual));
        b.addEventListener("click", () => {
          actual = area;
          for (const x of filtros.children) x.setAttribute("aria-pressed", String(x === b));
          pintar();
        });
        filtros.append(b);
      }
      pintar();
    })
    .catch(() => {
      lista.replaceChildren();
      const li = document.createElement("li");
      li.textContent = "No pude cargar las novedades.";
      lista.append(li);
    });
})();
