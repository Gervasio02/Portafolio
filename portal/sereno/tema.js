(() => {
  let elegido = null;
  try {
    elegido = localStorage.getItem("muestra-sereno:tema");
  } catch {}
  if (elegido === "noche" || elegido === "dia") document.documentElement.dataset.tema = elegido;
})();
