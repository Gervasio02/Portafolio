"use strict";
// Antes de pintar: qué herramienta es (cada una tiene su propio aspecto) y si
// la persona prefiere verla de noche. La elección se recuerda en el navegador.
(() => {
  const raiz = document.documentElement;
  const pagina = location.pathname.replace(/^\/|\/$/g, "");
  raiz.dataset.vista = { "": "inicio", datalab: "datalab", docflow: "docflow", cloudops: "cloudops", admin: "admin", docs: "api" }[pagina] || "inicio";
  const leer = () => {
    try {
      return localStorage.getItem("tema");
    } catch {
      return null;
    }
  };
  if (leer() === "oscuro") raiz.dataset.tema = "oscuro";
  document.addEventListener("DOMContentLoaded", () => {
    const boton = document.getElementById("tema");
    const pintar = () => (boton.textContent = raiz.dataset.tema === "oscuro" ? "Ver de día" : "Ver de noche");
    pintar();
    boton.addEventListener("click", () => {
      if (raiz.dataset.tema === "oscuro") delete raiz.dataset.tema;
      else raiz.dataset.tema = "oscuro";
      try {
        localStorage.setItem("tema", raiz.dataset.tema || "claro");
      } catch {
        /* vale solo para esta visita */
      }
      pintar();
    });
  });
})();
