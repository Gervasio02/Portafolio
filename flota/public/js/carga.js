// Pantalla de carga de la portada. Se carga en <head> (sin defer) para decidir antes de pintar.
// Se retira cuando están listas la foto de portada, las fuentes y, si hay temporada activa, sus efectos.
(() => {
  const root = document.documentElement;
  if (location.pathname !== '/') { root.dataset.sinCarga = ''; return; }
  const inicio = performance.now(), MINIMO = 500, MAXIMO = 7000;
  const esperar = (ms) => new Promise(ok => setTimeout(ok, ms));
  const evento = (nombre, ms) => Promise.race([new Promise(ok => document.addEventListener(nombre, ok, { once: true })), esperar(ms)]);
  // Se escuchan desde ya: pueden llegar antes de DOMContentLoaded
  const resuelta = evento('temporada:resuelta', 3000);
  const efectos = evento('temporada:lista', MAXIMO);
  const fotoLista = (img) => !img || img.complete ? Promise.resolve() : new Promise(ok => { img.addEventListener('load', ok, { once: true }); img.addEventListener('error', ok, { once: true }); });

  async function preparar() {
    await resuelta;
    if (root.dataset.temporada && !matchMedia('(prefers-reduced-motion: reduce)').matches) await efectos;
    else await Promise.all([fotoLista(document.getElementById('heroImage')), document.fonts?.ready]);
  }
  function retirar() {
    const pantalla = document.getElementById('pantallaCarga');
    if (!pantalla || pantalla.classList.contains('lista')) return;
    pantalla.classList.add('lista');
    pantalla.setAttribute('aria-busy', 'false');
    setTimeout(() => pantalla.remove(), 600);
  }
  document.addEventListener('DOMContentLoaded', async () => {
    await Promise.race([preparar(), esperar(MAXIMO)]);
    const falta = MINIMO - (performance.now() - inicio);
    if (falta > 0) await esperar(falta);
    retirar();
  }, { once: true });
})();
