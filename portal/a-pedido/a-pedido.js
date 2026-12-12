"use strict";

// App a pedido: pestañas de las seis etapas (con flechas del teclado) y el
// cuestionario de ejemplo que arma un resumen en el navegador. Nada se envía.

(() => {
  const tabs = [...document.querySelectorAll('[role="tab"]')];
  const mostrar = (tab, foco) => {
    for (const t of tabs) {
      const activo = t === tab;
      t.setAttribute("aria-selected", String(activo));
      t.tabIndex = activo ? 0 : -1;
      document.getElementById(t.getAttribute("aria-controls")).hidden = !activo;
    }
    if (foco) tab.focus();
    tab.scrollIntoView({ block: "nearest", inline: "nearest" });
  };
  tabs.forEach((tab, i) => {
    tab.addEventListener("click", () => mostrar(tab, false));
    tab.addEventListener("keydown", (e) => {
      const paso = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (e.key === "Home") mostrar(tabs[0], true);
      else if (e.key === "End") mostrar(tabs.at(-1), true);
      else if (paso) mostrar(tabs.at((i + paso) % tabs.length), true);
      else return;
      e.preventDefault();
    });
  });

  const form = document.getElementById("cuestionario");
  const error = document.getElementById("cuestionario-error");
  const salida = document.getElementById("resumen-proyecto");
  const textos = {
    problema: { stock: "Que el stock cuadre siempre", ventas: "Saber cuánto se vende por producto", reponer: "Saber qué reponer y cuándo" },
    origen: { planillas: "planillas Excel", sistema: "un sistema aislado", papel: "cuaderno o papel" },
  };
  const nombres = { problema: "qué quieres resolver", productos: "cuántos productos", usuarios: "cuántas personas", origen: "dónde está la información", fecha: "para cuándo" };

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const faltan = [];
    for (const campo of form.elements) {
      if (!campo.name) continue;
      const vacio = !campo.value.trim() || (campo.type === "number" && !campo.checkValidity());
      campo.setAttribute("aria-invalid", String(vacio));
      if (vacio) faltan.push(nombres[campo.name]);
    }
    if (faltan.length) {
      error.textContent = `Falta indicar: ${faltan.join(", ")}.`;
      error.hidden = false;
      salida.hidden = true;
      form.querySelector('[aria-invalid="true"]').focus();
      return;
    }
    error.hidden = true;
    const d = Object.fromEntries(new FormData(form));
    const productos = Number(d.productos);
    const semanas = productos > 5000 || Number(d.usuarios) > 20 ? 6 : 4;
    const filas = [
      ["Objetivo", textos.problema[d.problema]],
      ["Punto de partida", `Información en ${textos.origen[d.origen]}; se importa en la primera semana.`],
      ["Tamaño", `${productos.toLocaleString("es-CL")} productos y ${d.usuarios} usuario(s) con roles.`],
      ["Primera entrega", `${semanas} semanas en entregas semanales, con piloto antes de producción.`],
      ["Fecha pedida", d.fecha.trim()],
      ["Fuera de alcance", "Facturación electrónica y tienda en línea, para una segunda etapa."],
    ];
    salida.replaceChildren();
    const h = document.createElement("h4");
    h.textContent = "Resumen del proyecto (borrador)";
    const dl = document.createElement("dl");
    for (const [k, v] of filas) {
      const dt = document.createElement("dt");
      dt.textContent = k;
      const dd = document.createElement("dd");
      dd.textContent = v;
      dl.append(dt, dd);
    }
    salida.append(h, dl);
    salida.hidden = false;
  });
})();
