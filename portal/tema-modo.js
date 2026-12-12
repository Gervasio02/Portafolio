"use strict";
// Tema claro u oscuro. El sitio es oscuro por defecto; la persona puede
// cambiarlo con el botón que este script agrega a la navegación. La elección
// se guarda en este navegador y se aplica antes de pintar, sin parpadeo.
(() => {
  const raiz = document.documentElement;
  try {
    if (localStorage.getItem("tema") === "claro") raiz.dataset.tema = "claro";
  } catch {
    /* sin almacenamiento: queda el tema oscuro */
  }

  const pintar = (boton) => {
    const claro = raiz.dataset.tema === "claro";
    boton.textContent = claro ? "☾" : "☀";
    boton.setAttribute("aria-label", claro ? "Usar tema oscuro" : "Usar tema claro");
    boton.setAttribute("aria-pressed", String(claro));
    boton.title = boton.getAttribute("aria-label");
  };

  const agregar = () => {
    const nav = document.querySelector(".top nav");
    if (!nav || nav.querySelector(".boton-tema")) return;
    const boton = document.createElement("button");
    boton.type = "button";
    boton.className = "boton-tema";
    boton.dataset.noContar = "";
    pintar(boton);
    boton.addEventListener("click", () => {
      const claro = raiz.dataset.tema !== "claro";
      if (claro) raiz.dataset.tema = "claro";
      else delete raiz.dataset.tema;
      try {
        localStorage.setItem("tema", claro ? "claro" : "oscuro");
      } catch {
        /* se aplica solo en esta visita */
      }
      pintar(boton);
    });
    nav.append(boton);
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", agregar);
  else agregar();
})();
