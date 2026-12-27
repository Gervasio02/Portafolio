// Dos ayudas sobre páginas que funcionan sin JavaScript: poner una hoja sobre la otra y la visita guiada.
'use strict';

const sinMovimiento = matchMedia('(prefers-reduced-motion: reduce)');

/* Poner la hoja nueva sobre la antigua */
(() => {
  const hojas = document.querySelector('[data-hojas]');
  const boton = document.querySelector('[data-calco]');
  if (!hojas || !boton) return;

  const [antigua, nueva] = hojas.querySelectorAll('.hoja');
  const texto = document.querySelector('[data-calco-texto]');
  const alInicio = texto.textContent;
  const calzan = !hojas.querySelector('.distinta');
  let encima = false;

  const colocar = () => {
    nueva.style.transform = encima
      ? `translate(${antigua.offsetLeft - nueva.offsetLeft}px, ${antigua.offsetTop - nueva.offsetTop}px)`
      : '';
  };
  boton.addEventListener('click', () => {
    encima = !encima;
    hojas.classList.toggle('encima', encima);
    boton.setAttribute('aria-pressed', encima);
    boton.textContent = encima ? 'Separar las hojas' : 'Poner la hoja nueva encima';
    texto.textContent = !encima ? alInicio : calzan ? 'Calzan: se lee una sola tabla.' : 'No calzan: donde hay diferencia, los números salen dobles.';
    colocar();
    if (encima && hojas.getBoundingClientRect().top < 0) {
      hojas.scrollIntoView({ behavior: sinMovimiento.matches ? 'auto' : 'smooth', block: 'start' });
    }
    document.dispatchEvent(new CustomEvent('calco'));
  });
  addEventListener('resize', colocar);
  boton.closest('.calco').hidden = false;
})();

/* Visita guiada: del plano a la vuelta atrás */
(() => {
  const caja = document.getElementById('visita');
  if (!caja) return;

  const { pagina, estado } = document.body.dataset;
  const CLAVE = 'modernizador.visita';
  let calcoPuesto = false;

  // «hecho» mira la página real: el paso avanza cuando la persona hace la acción.
  const PASOS = [
    {
      titulo: 'Abre la pieza roja',
      que: 'En el plano, toca el recinto rojo. Es el cálculo de cuotas.',
      porque: 'Se parte por una pieza chica y separada. Si algo falla, no se cae el resto.',
      donde: '/', control: '#pieza-motor',
      hecho: () => pagina === 'comparar',
    },
    {
      titulo: 'Calcula uno que vence el 31',
      que: 'En la barra del formulario, elige «Vence el 31».',
      porque: 'Los casos raros son los que se pierden al cambiar un sistema.',
      donde: '/comparar', control: '#ejemplo-fin-de-mes',
      hecho: () => pagina === 'comparar' && estado === 'fin-de-mes',
    },
    {
      titulo: 'Pon una hoja sobre la otra',
      que: 'Usa el botón bajo las tablas. Si los números calzan, se lee una sola.',
      porque: 'Así se comprueba que cobra lo mismo, sin creerle a nadie.',
      donde: '/comparar?ejemplo=fin-de-mes', control: '[data-calco]',
      hecho: () => calcoPuesto,
    },
    {
      titulo: 'Mete un error bien intencionado',
      que: 'Elige «Fin de mes arreglado» y mira cuántos créditos lo delatan.',
      porque: 'Parece una mejora, pero le cambia fechas e intereses a los clientes.',
      donde: '/romper', control: '#error-fin-de-mes',
      hecho: () => pagina === 'romper' && estado === 'fin-de-mes',
    },
    {
      titulo: 'Dale el mando con ese error',
      que: 'Elige «Responde el nuevo» y mira a cuántos clientes les llega mal.',
      porque: 'Por eso primero calculan los dos, con el antiguo al mando.',
      donde: '/gradual?quien=ambos&falla=fin-de-mes', control: '#turno-nuevo',
      hecho: () => pagina === 'gradual' && estado === 'nuevo-con-falla',
    },
    {
      titulo: 'Vuelve atrás',
      que: 'Usa el botón «Volver al antiguo».',
      porque: 'Poder devolverse en un paso es lo que permite avanzar sin miedo.',
      donde: '/gradual?quien=nuevo&falla=fin-de-mes', control: '#volver',
      hecho: () => pagina === 'gradual' && estado.startsWith('antiguo'),
    },
  ];

  const leer = () => {
    try {
      const { paso, abierta } = JSON.parse(localStorage.getItem(CLAVE)) ?? {};
      return { paso: Number.isInteger(paso) && paso >= 0 && paso <= PASOS.length ? paso : 0, abierta: abierta === true };
    } catch {
      return { paso: 0, abierta: false };
    }
  };
  const visita = leer();
  const guardar = () => {
    try { localStorage.setItem(CLAVE, JSON.stringify(visita)); } catch { /* sin almacenamiento, dura esta página */ }
  };

  const crear = (etiqueta, clase, texto) => {
    const nodo = document.createElement(etiqueta);
    if (clase) nodo.className = clase;
    if (texto) nodo.textContent = texto;
    return nodo;
  };
  const accion = (texto, clase, hacer) => {
    const boton = crear('button', clase, texto);
    boton.type = 'button';
    boton.addEventListener('click', hacer);
    return boton;
  };
  const cambiar = (paso, abierta) => {
    visita.paso = paso;
    visita.abierta = abierta;
    guardar();
    pintar();
    caja.querySelector('h2, button')?.focus();
  };

  function pintar() {
    caja.replaceChildren();
    caja.classList.toggle('visita-cerrada', !visita.abierta);
    quitarNube();

    if (!visita.abierta) {
      const empezada = visita.paso > 0 && visita.paso < PASOS.length;
      if (!empezada && visita.paso === 0) caja.append(crear('p', '', 'Seis pasos, unos tres minutos: del plano a la vuelta atrás.'));
      caja.append(accion(empezada ? `Seguir la visita, paso ${visita.paso + 1}` : visita.paso ? 'Repetir la visita' : 'Empezar la visita', 'boton', () => cambiar(empezada ? visita.paso : 0, true)));
      return;
    }

    const avance = crear('div', 'avance');
    avance.setAttribute('aria-hidden', 'true');
    PASOS.forEach((_, i) => avance.append(crear('i', i < visita.paso ? 'hecho' : i === visita.paso ? 'ahora' : '')));
    const acciones = crear('div', 'acciones');
    const paso = PASOS[visita.paso];

    if (!paso) {
      const titulo = crear('h2', '', 'Visita terminada');
      titulo.tabIndex = -1;
      const enlace = crear('a', '', 'Ver quién decidió cada cosa');
      enlace.href = '/bitacora';
      const texto = crear('p', '', 'Viste el recorrido completo: una pieza, la comparación, un error detectado y la vuelta atrás. ');
      texto.append(enlace);
      acciones.append(accion('Cerrar', 'boton', () => cambiar(PASOS.length, false)), accion('Repetir', 'enlace', () => { location.href = '/'; visita.paso = 0; guardar(); }));
      caja.append(avance, titulo, texto, acciones);
      return;
    }

    const titulo = crear('h2', '', `${visita.paso + 1}. ${paso.titulo}`);
    titulo.tabIndex = -1;
    const control = document.querySelector(paso.control);
    acciones.append(
      accion(control ? 'Muéstrame' : 'Llévame', 'boton', () => {
        if (!control) { location.href = paso.donde; return; }
        control.scrollIntoView({ behavior: sinMovimiento.matches ? 'auto' : 'smooth', block: 'center' });
        control.focus({ preventScroll: true });
      }),
      accion('Saltar', 'enlace', () => cambiar(visita.paso + 1, true)),
      accion('Cerrar', 'enlace', () => cambiar(visita.paso, false)),
    );
    caja.append(avance, titulo, crear('p', '', paso.que), crear('p', 'porque', paso.porque), acciones);
    if (control) ponerNube(control);
  }

  // En pantallas angostas el rótulo queda lejos del resultado: la visita se acerca a lo que hay que mirar.
  function ubicar() {
    const resultado = document.getElementById('resultado');
    if (!resultado || !visita.abierta || !matchMedia('(max-width: 999px)').matches) return;
    if (calcoPuesto) document.querySelector('.calco').after(caja);
    else if (location.hash === '#resultado') {
      resultado.prepend(caja);
      resultado.scrollIntoView({ block: 'start' });
    }
  }

  /* La nube de revisión con que se marca un cambio en un plano */
  let nube = null;
  let observador = null;
  function quitarNube() {
    nube?.remove();
    observador?.disconnect();
    nube = observador = null;
  }
  function ponerNube(control) {
    const SVG = 'http://www.w3.org/2000/svg';
    nube = document.createElementNS(SVG, 'svg');
    nube.classList.add('nube');
    nube.setAttribute('aria-hidden', 'true');
    const trazo = document.createElementNS(SVG, 'path');
    nube.append(trazo);
    document.body.append(nube);

    const dibujar = () => {
      const r = control.getBoundingClientRect();
      const margen = 9;
      const ancho = r.width + margen * 2;
      const alto = r.height + margen * 2;
      const lado = (largo, x, y) => {
        const arcos = Math.max(2, Math.round(largo / 20));
        const radio = largo / arcos / 2 * 1.08;
        return `a${radio} ${radio} 0 0 1 ${x * largo / arcos} ${y * largo / arcos}`.repeat(arcos);
      };
      nube.style.left = `${r.left + scrollX - margen}px`;
      nube.style.top = `${r.top + scrollY - margen}px`;
      nube.setAttribute('width', ancho);
      nube.setAttribute('height', alto);
      trazo.setAttribute('d', `M0 0${lado(ancho, 1, 0)}${lado(alto, 0, 1)}${lado(ancho, -1, 0)}${lado(alto, 0, -1)}`);
    };
    observador = new ResizeObserver(dibujar);
    observador.observe(document.body);
    observador.observe(control);
    document.fonts?.ready.then(() => { if (nube) dibujar(); });
  }

  const avanzar = () => {
    let cambio = false;
    // Un solo paso por acción: así se alcanza a leer cada uno.
    if (visita.abierta && PASOS[visita.paso]?.hecho()) {
      visita.paso += 1;
      cambio = true;
      guardar();
    }
    return cambio;
  };
  document.addEventListener('calco', () => {
    calcoPuesto = true;
    if (avanzar()) {
      ubicar();
      pintar();
    }
  });

  avanzar();
  caja.setAttribute('aria-live', 'polite');
  caja.hidden = false;
  ubicar();
  pintar();
})();
