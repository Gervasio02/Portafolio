"use strict";
// Aplica el tema guardado (claro u oscuro) antes de pintar la página, para
// que no parpadee. Sin preferencia guardada, sigue al sistema.
(() => {
  try {
    const t = localStorage.getItem("tema");
    if (t === "claro" || t === "oscuro") document.documentElement.dataset.tema = t;
  } catch {
    /* sin almacenamiento: sigue al sistema */
  }
})();
