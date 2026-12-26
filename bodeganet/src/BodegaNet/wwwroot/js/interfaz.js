"use strict";

// Menú plegable en pantallas angostas. Sin JavaScript queda siempre a la vista.
const abrir = document.querySelector(".abrir-menu");
if (abrir) {
    const zona = document.getElementById("menu");
    const cambiar = (abierto) => {
        abrir.setAttribute("aria-expanded", String(abierto));
        zona.classList.toggle("cerrado", !abierto);
    };
    abrir.hidden = false;
    cambiar(false);
    abrir.addEventListener("click", () => cambiar(abrir.getAttribute("aria-expanded") !== "true"));
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && abrir.getAttribute("aria-expanded") === "true") {
            cambiar(false);
            abrir.focus();
        }
    });
}

// Un envío por clic. El servidor también descarta los repetidos.
document.addEventListener("submit", (e) => {
    const formulario = e.target;
    if (formulario.method !== "post" || e.defaultPrevented) return;
    if (formulario.dataset.enviando) {
        e.preventDefault();
        return;
    }
    formulario.dataset.enviando = "si";
    e.submitter?.setAttribute("aria-busy", "true");
});

// Al volver con «Atrás» el navegador puede mostrar un formulario ya usado: se pide uno nuevo.
window.addEventListener("pageshow", (e) => {
    if (e.persisted) location.reload();
});

// Tras un error, el foco va al primer campo por corregir o, si es de toda la hoja, a su mensaje.
const invalido = document.querySelector("main [aria-invalid='true']");
const mensaje = document.querySelector("main .validation-summary-errors");
if (invalido) {
    invalido.focus();
} else if (mensaje) {
    mensaje.tabIndex = -1;
    mensaje.focus();
}
