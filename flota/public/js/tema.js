// Se ejecuta antes de cargar los estilos: el tema sigue siempre al dispositivo (claro u oscuro)
// y se actualiza en vivo si el usuario lo cambia en su equipo. No hay selector manual.
// Excepción: la página de inicio (no la flota ni la cuenta) es siempre oscura, con la portada 3D de fondo.
(() => {
  const raiz = document.documentElement;
  const q = new URLSearchParams(location.search);
  const inicio = location.pathname === '/' && q.get('seccion') !== 'flota' && !q.has('tipo') && !q.has('vehiculo');
  raiz.classList.toggle('inicio3d', inicio);
  const oscuro = matchMedia('(prefers-color-scheme: dark)');
  const aplicar = () => { raiz.dataset.theme = inicio || oscuro.matches ? 'dark' : 'light'; };
  aplicar();
  oscuro.addEventListener('change', aplicar);
  // Limpia la preferencia que guardaba el antiguo selector de tema.
  try { localStorage.removeItem('tema'); } catch { /* almacenamiento bloqueado: no hay nada que limpiar */ }
})();
