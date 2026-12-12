"use strict";

// Recorrido de 2 minutos para quien evalúa: un diálogo con cinco pasos.
// Se navega con los botones o con las flechas; Esc lo cierra.

(() => {
  const dialogo = document.getElementById("recorrido");
  const abrir = document.querySelector("[data-recorrido]");
  if (!dialogo || !abrir || typeof dialogo.showModal !== "function") return;
  const diapos = [...dialogo.querySelectorAll("[data-diapo]")];
  const paso = document.getElementById("recorrido-paso");
  const ant = dialogo.querySelector("[data-recorrido-ant]");
  const sig = dialogo.querySelector("[data-recorrido-sig]");
  let i = 0;

  const ir = (n) => {
    i = Math.max(0, Math.min(diapos.length - 1, n));
    diapos.forEach((d, k) => (d.hidden = k !== i));
    paso.textContent = `${i + 1} de ${diapos.length}`;
    ant.disabled = i === 0;
    sig.textContent = i === diapos.length - 1 ? "Terminar" : "Siguiente →";
  };

  abrir.addEventListener("click", () => {
    ir(0);
    dialogo.showModal();
  });
  ant.addEventListener("click", () => ir(i - 1));
  sig.addEventListener("click", () => (i === diapos.length - 1 ? dialogo.close() : ir(i + 1)));
  dialogo.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") ir(i + 1);
    if (e.key === "ArrowLeft") ir(i - 1);
  });
  // Un enlace interno cierra el diálogo antes de navegar.
  dialogo.addEventListener("click", (e) => {
    if (e.target === dialogo) dialogo.close();
    if (e.target.closest("a")) dialogo.close();
  });
})();
