"use strict";
// Tema claro u oscuro. Se aplica antes de pintar y se recuerda en el navegador.
(() => {
  const raiz = document.documentElement;
  const leer = () => {
    try {
      return localStorage.getItem("tema");
    } catch {
      return null;
    }
  };
  if (leer() === "claro") raiz.dataset.tema = "claro";
  document.addEventListener("DOMContentLoaded", () => {
    const boton = document.getElementById("tema");
    const pintar = () => {
      const claro = raiz.dataset.tema === "claro";
      boton.textContent = claro ? "☾" : "☀";
      boton.setAttribute("aria-label", claro ? "Usar tema oscuro" : "Usar tema claro");
      boton.title = boton.getAttribute("aria-label");
    };
    pintar();
    boton.addEventListener("click", () => {
      if (raiz.dataset.tema === "claro") delete raiz.dataset.tema;
      else raiz.dataset.tema = "claro";
      try {
        localStorage.setItem("tema", raiz.dataset.tema || "oscuro");
      } catch {
        /* vale solo para esta visita */
      }
      pintar();
    });
  });
})();
