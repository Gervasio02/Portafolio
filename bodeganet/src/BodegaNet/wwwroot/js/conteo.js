"use strict";

// El ejemplo de la portada. Sin JavaScript se lee completo, con la respuesta a la vista.
const formulario = document.querySelector(".conteo-respuesta");
const entrada = document.getElementById("conteo-cantidad");
const lectura = document.querySelector(".conteo-lectura");
const resultado = document.getElementById("conteo-resultado");
const cajas = [...document.querySelectorAll(".conteo-cajas span")];

formulario.hidden = false;
resultado.hidden = true;

document.querySelector(".conteo-rack").addEventListener("click", (e) => {
    const caja = e.target.closest(".conteo-cajas span");
    if (!caja) return;
    caja.classList.toggle("contada");
    entrada.value = cajas.filter((c) => c.classList.contains("contada")).length;
});

formulario.addEventListener("submit", (e) => {
    e.preventDefault();
    if (entrada.value === "" || Number(entrada.value) < 0) {
        lectura.textContent = "Primero cuenta las cajas del rack: tócalas o escribe cuántas ves.";
        entrada.focus();
        return;
    }
    const contadas = Number(entrada.value);
    lectura.textContent = contadas === cajas.length
        ? "Contaste bien: son 14."
        : `Anotaste ${contadas}, pero son ${cajas.length}: 7 en Central, 4 en Norte y 3 en Sur.`;
    for (const caja of cajas) caja.classList.add("contada");
    resultado.hidden = false;
});
