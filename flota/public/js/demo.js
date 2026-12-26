// Muestra de portafolio: franja con la guía, los correos simulados, las cuentas de ejemplo y el enlace al portafolio.
// El servidor solo agrega este archivo cuando RENTACAR_DEMO=1.
(() => {
  const crear = (etiqueta, clase, texto) => {
    const el = document.createElement(etiqueta);
    if (clase) el.className = clase;
    if (texto) el.textContent = texto;
    return el;
  };
  const boton = (clase, texto, accion) => {
    const b = crear('button', clase, texto);
    b.type = 'button';
    b.addEventListener('click', accion);
    return b;
  };
  const pedir = window.fetch.bind(window);
  const enviar = (ruta, datos = {}) => pedir(ruta, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos) });
  const hora = new Intl.DateTimeFormat('es-CL', { hour: '2-digit', minute: '2-digit' });
  // La guía avanza con lo que la persona hace: escucha el resultado de cada llamada.
  const avisar = (detail) => document.dispatchEvent(new CustomEvent('muestra:accion', { detail }));
  // Qué es cada cuenta, dicho por su situación y no por su rol.
  const fichas = {
    administrador: { titulo: 'Administración', detalle: 'Atiende el mesón: revisa cotizaciones, entrega y recibe autos, y lleva la flota.', guia: 'Entregar un auto y recibir otro' },
    cliente: { titulo: 'Cliente con un arriendo en curso', detalle: 'Camila ya tiene un auto afuera, comprobantes guardados y una cotización por pagar.', guia: 'Seguir un arriendo y pagar el próximo' },
    'cliente.nuevo': { titulo: 'Cliente recién registrado', detalle: 'Matías todavía no arrienda. Sirve para hacer el recorrido completo desde cero.', guia: 'Arrendar un auto de principio a fin' },
  };

  const franja = crear('div', 'franja');
  franja.setAttribute('role', 'region');
  franja.setAttribute('aria-label', 'Demostración');
  const rotulo = crear('p', 'franja-texto', 'Demostración con datos ficticios');
  const guia = boton('franja-boton', 'Guía', () => window.GuiaRentacar?.alternar());
  guia.id = 'abrirGuia';
  const panel = crear('div', 'muestra-panel');
  panel.id = 'muestraPanel';
  const abrir = boton('franja-boton', '', () => mostrar(panel.hidden));
  abrir.setAttribute('aria-controls', panel.id);
  const contador = crear('b', 'muestra-contador');
  contador.hidden = true;
  abrir.append(crear('span', '', 'Muestra'), contador);
  const volver = crear('a', 'franja-boton', 'Portafolio');
  volver.href = 'https://gervasio.sbs/casos/flota/';
  const aviso = crear('p', 'muestra-aviso');
  aviso.setAttribute('role', 'status');
  const cuentas = crear('ul', 'muestra-cuentas');
  const correos = crear('ul', 'muestra-correos');
  const reiniciar = boton('muestra-reiniciar', 'Reiniciar la muestra', async () => {
    reiniciar.disabled = true;
    const r = await enviar('/api/demo/reiniciar').catch(() => null);
    if (r?.ok) {
      window.GuiaRentacar?.olvidar();
      return location.assign('/');
    }
    reiniciar.disabled = false;
    aviso.textContent = 'No se pudo reiniciar. Vuelve a intentarlo.';
  });
  panel.append(crear('p', '', 'Autos, precios, personas y cuentas son de ejemplo. No hay cobros reales ni se envían correos. Tu copia es privada y se borra tras 45 minutos sin uso, o antes si la muestra se apaga por falta de visitas.'),
    aviso, crear('h2', '', 'Correos simulados'), correos, crear('h2', '', 'Cambiar de cuenta'), cuentas, reiniciar);
  franja.append(rotulo, guia, abrir, volver, panel);
  const saltar = document.querySelector('body > .skip');
  if (saltar) saltar.after(franja); else document.body.prepend(franja);

  function mostrar(si) {
    panel.hidden = !si;
    abrir.setAttribute('aria-expanded', String(si));
    if (si) contador.hidden = true;
  }
  mostrar(false);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden) { mostrar(false); abrir.focus(); }
  });
  document.addEventListener('click', (e) => { if (!panel.hidden && !franja.contains(e.target)) mostrar(false); });

  async function entrar(cuenta, control) {
    control.disabled = true;
    aviso.textContent = '';
    const r = await enviar('/api/login', { usuario: cuenta.usuario, password: cuenta.clave }).catch(() => null);
    if (r?.ok) {
      avisar({ metodo: 'POST', ruta: '/api/login', ok: true, cuerpo: { usuario: cuenta.usuario } });
      location.assign(cuenta.rol === 'admin' ? '/app' : '/mi-cuenta');
      return true;
    }
    control.disabled = false;
    aviso.textContent = (await r?.json().catch(() => null))?.error || 'No se pudo entrar. Vuelve a intentarlo.';
    return aviso.textContent;
  }

  // Fichas visibles en la pantalla de ingreso, bajo el formulario publicado.
  function fichasDeIngreso(lista) {
    const form = document.querySelector('#loginForm');
    if (!form) return;
    const seccion = crear('section', 'fichas');
    seccion.append(crear('h2', '', 'Cuentas para probar'));
    const ul = crear('ul');
    for (const c of lista) {
      const f = fichas[c.usuario] || { titulo: c.nombre, detalle: c.detalle };
      const li = crear('li'), cuerpo = crear('div', 'hoja ficha-cuerpo'), datos = crear('dl', 'renglones');
      for (const [nombre, valor] of [['Usuario', c.usuario], ['Contraseña', c.clave]]) datos.append(crear('dt', '', nombre), crear('dd', '', valor));
      const ingresar = boton('button primary', 'Entrar', () => {
        form.elements.usuario.value = c.usuario;
        form.elements.password.value = c.clave;
        form.requestSubmit();
      });
      ingresar.setAttribute('aria-label', 'Entrar como ' + c.usuario);
      cuerpo.append(crear('p', '', f.detalle), datos);
      if (f.guia) cuerpo.append(crear('p', 'ficha-guia', 'Guía: ' + f.guia.toLowerCase() + '.'));
      cuerpo.append(ingresar);
      li.append(crear('h3', 'carpeta-lengueta', f.titulo), cuerpo);
      ul.append(li);
    }
    seccion.append(ul);
    form.closest('.account-card').after(seccion);
    const acomodar = () => { seccion.hidden = form.hidden; };
    new MutationObserver(acomodar).observe(form, { attributes: true, attributeFilter: ['hidden'] });
    acomodar();
  }

  let ultimo = 0, listo = false;
  const muestra = window.Muestra = { estado: null, fichas, entrar };
  async function actualizar() {
    const r = await pedir('/api/demo').catch(() => null);
    if (!r?.ok) return;
    const estado = muestra.estado = await r.json();
    if (!listo) {
      for (const c of estado.cuentas) {
        const li = crear('li'), b = boton('', '', () => entrar(c, b));
        b.append(crear('strong', '', c.usuario), crear('span', '', fichas[c.usuario]?.titulo || c.nombre));
        li.append(b);
        cuentas.append(li);
      }
      fichasDeIngreso(estado.cuentas);
    }
    const nuevos = estado.correos.filter((c) => c.id > ultimo).length;
    correos.replaceChildren(...(estado.correos.length ? estado.correos.map((c) => {
      const li = crear('li'), a = crear('a', '', c.asunto);
      a.href = '/demo/correo/' + c.id;
      a.target = '_blank';
      a.rel = 'noopener';
      li.append(a, crear('span', '', `Para ${c.para}, a las ${hora.format(c.fecha)}`));
      return li;
    }) : [crear('li', 'muestra-vacio', 'Cotiza un auto o crea una cuenta y verás aquí el correo que recibiría el cliente.')]));
    if (listo && nuevos && panel.hidden) {
      contador.textContent = nuevos === 1 ? '1 correo' : nuevos + ' correos';
      contador.hidden = false;
    }
    ultimo = estado.correos[0]?.id || 0;
    listo = true;
    document.dispatchEvent(new Event('muestra:estado'));
  }

  // Tras cada acción se revisa si la aplicación generó un correo y se le avisa a la guía.
  window.fetch = async (...args) => {
    const r = await pedir(...args);
    const metodo = args[1]?.method || 'GET', ruta = new URL(args[0]?.url || args[0], location.href).pathname;
    if (metodo !== 'GET') setTimeout(actualizar, 400);
    if (ruta.startsWith('/api/') && /json/.test(r.headers.get('content-type') || '')) {
      r.clone().json().catch(() => null).then((datos) => {
        let cuerpo = null;
        try { cuerpo = JSON.parse(args[1]?.body); } catch { }
        // La clave nunca sale de la llamada.
        if (cuerpo?.password) delete cuerpo.password;
        avisar({ metodo, ruta, ok: r.ok, datos, cuerpo });
      });
    }
    return r;
  };
  void actualizar();
})();
