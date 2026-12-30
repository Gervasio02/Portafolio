"use strict";

// Solo el texto del visitante y las intenciones locales eligen herramientas.
// Las respuestas generadas y las propuestas nunca se interpretan como órdenes.
window.crearAgente = ({ base, mensajes, burbuja, cerrar, api, enProduccion }) => {
  const correo = "Gervasiot19@gmail.com";
  const tienda = window.TiendaDePrueba;
  const destinos = [
    ["Inicio", "index.html", /inicio|portada|principal/],
    ["Proyectos", "proyectos/index.html", /proyectos|catalogo/],
    ["Trayectoria", "index.html#historia", /trayectoria|historia|experiencia/],
    ["CV", "cv.html", /\bcv\b|curricul/],
    ["Contacto", "index.html#contacto", /contacto|formulario/],
    ["A pedido", "a-pedido/index.html", /a pedido|a medida/],
    ["Caso de automatización", "casos/automatizacion/index.html", /casos?|automatizacion/],
    ["Taller 3D", "3d/index.html", /3d/],
    ["Laboratorio de IA", "laboratorio-ia/index.html", /laboratorio|algoritmos|al gato/],
    ["Arquitectura", "arquitectura/index.html", /arquitectura/],
    ["Estado", "estado/index.html", /estado/],
    ["Métricas", "metricas/index.html", /metricas/],
    ["Novedades", "novedades/index.html", /novedades/],
    ["Red neuronal", "asistente/index.html", /red neuronal|asistente/],
    ["TiendaNova", "tiendanova/index.html#demo", /tienda/],
    ["TaskFlow", "taskflow/index.html#demo", /task ?flow|tableros/],
    ["ReservaYa", "reservaya/index.html#demo", /reserva|canchas/],
    ["Sellito", "casos/sellito/index.html", /\bsellito\b|tarjeta de sellos|fidelizacion/],
    ["BodegaNet", "bodeganet/index.html", /bodega/],
    ["Rentacar", "casos/flota/index.html", /flota|rentacar|arriendo de autos/],
    ["Caja", "casos/caja/index.html", /\bcaja\b|punto de venta/],
    ["Modernizador", "casos/modernizador/index.html", /modernizador|migracion/],
    ["Cuadra", "casos/cuadra/index.html", /\bcuadra\b|cartola|conciliacion/],
    ["Sereno", "casos/sereno/index.html", /\bsereno\b|panel de control/],
    ["Agente de empleo", "casos/empleo/index.html", /agente de empleo|postulaciones/],
    ["Interrogatorio", "interrogatorio/index.html", /interrogatorio/],
    ["Snake", "index.html#snake", /snake|serpiente/],
    ["CloudOps", "cargando/index.html?app=cloudops", /cloud ?ops/],
    ["DataLab", "cargando/index.html?app=datalab", /data ?lab/],
    ["DocFlow", "cargando/index.html?app=docflow", /doc ?flow/],
  ];
  const fin = () => { mensajes.scrollTop = mensajes.scrollHeight; };
  function crear(tipo, texto, clase) {
    const el = document.createElement(tipo);
    el.textContent = texto;
    if (clase) el.className = clase;
    return el;
  }

  function boton(texto, accion) {
    const b = crear("button", texto);
    b.type = "button";
    b.addEventListener("click", accion);
    return b;
  }

  function tarea(titulo, detalle) {
    const caja = crear("div", "", "asis-tarea");
    caja.append(crear("strong", titulo), crear("p", detalle));
    mensajes.append(caja);
    return caja;
  }

  function menu() {
    const caja = crear("div", "", "asis-acciones");
    caja.append(
      boton("Explorar página", explorar),
      boton("Simular pedido", pedido),
      boton("Contactar", () => contactar(false)),
      boton("Enseñarme", ensenar),
    );
    mensajes.append(caja);
    fin();
  }

  function ir(ruta) {
    cerrar();
    location.assign(new URL(ruta, base));
  }

  function explorar() {
    const titulo = document.querySelector("main h1")?.innerText || document.title;
    const caja = tarea(titulo, document.querySelector('meta[name="description"]')?.content || "Explore esta página.");
    const secciones = [...document.querySelectorAll("main h2, footer h2")]
      .filter(h => h.getClientRects().length && h.innerText.trim());
    if (secciones.length) {
      caja.append(crear("strong", "En esta página"));
      const lista = crear("div", "", "asis-acciones");
      for (const h of secciones) {
        lista.append(boton(h.innerText, () => {
          cerrar();
          h.tabIndex = -1;
          h.focus({ preventScroll: true });
          h.scrollIntoView({ block: "center" });
        }));
      }
      caja.append(lista);
    }
    const recorrer = boton("Ver destinos del portafolio", () => {
      const lista = crear("div", "", "asis-acciones");
      for (const [nombre, ruta] of destinos) lista.append(boton(nombre, () => ir(ruta)));
      recorrer.replaceWith(lista);
      lista.firstElementChild.focus();
    });
    caja.append(recorrer);
    fin();
    mensajes.scrollTop = caja.offsetTop;
  }

  function contactar(empleo) {
    const caja = tarea("Escribir a Gervasio", correo);
    const asunto = empleo ? "Oportunidad laboral" : "Desarrollo de un proyecto";
    const cuerpo = empleo
      ? "Hola, Gervasio. Me gustaría conversar contigo sobre una oportunidad laboral y coordinar una entrevista."
      : "Hola, Gervasio. Me quiero comunicar contigo para coordinar el desarrollo de un proyecto.";
    const gmail = new URL("https://mail.google.com/mail/");
    gmail.search = new URLSearchParams({ view: "cm", fs: "1", to: correo, su: asunto, body: cuerpo });
    const abrir = crear("a", "Abrir borrador en Gmail");
    abrir.href = gmail.href;
    abrir.target = "_blank";
    abrir.rel = "noopener noreferrer";
    const alternativo = crear("a", "Usar otra aplicación");
    alternativo.href = "mailto:" + correo + "?subject=" + encodeURIComponent(asunto) + "&body=" + encodeURIComponent(cuerpo);
    abrir.dataset.noContar = alternativo.dataset.noContar = "";
    caja.append(
      crear("strong", asunto), crear("p", cuerpo),
      crear("p", "Puede editar el mensaje antes de enviarlo.", "asis-aviso"),
      abrir, alternativo,
      boton(empleo ? "Consultar por un proyecto" : "Ofrecer trabajo", () => {
        caja.remove();
        contactar(!empleo);
      }),
    );
    fin();
  }

  function pedido() {
    if (!tienda) {
      const caja = tarea("Pedido de prueba", "En TiendaNova podrá elegir productos y confirmar un pago ficticio. Sin cobros ni envíos.");
      caja.append(boton("Abrir simulador en TiendaNova", () => ir("tiendanova/index.html#pedido-demo")));
      fin();
      return;
    }
    mensajes.querySelector(".asis-pedido")?.remove();
    const caja = tarea("Carrito de TiendaNova", "Sin cobros ni envíos. Pruebe «agrega dos cuadernos».");
    caja.classList.add("asis-pedido");
    const { productos, total } = tienda.consultar();
    for (const [i, p] of productos.entries()) {
      const fila = crear("div", "", "asis-producto");
      const control = (nombre, cambio, desactivado) => {
        const b = boton(cambio > 0 ? "+" : "−", () => {
          tienda.cambiar(i, cambio);
          pedido();
        });
        b.disabled = desactivado;
        b.setAttribute("aria-label", nombre + " " + p.nombre);
        return b;
      };
      fila.append(
        crear("span", p.nombre + " · " + (p.disponibles ? p.precio : "Agotado")),
        control("Quitar", -1, !p.unidades), crear("strong", p.unidades),
        control("Agregar", 1, p.unidades >= p.disponibles),
      );
      caja.append(fila);
    }
    const confirmar = boton("Confirmar pedido de prueba", () => {
      const id = tienda.confirmar(productos.map(p => p.unidades));
      caja.remove();
      if (!id) {
        burbuja("bot", "El carrito cambió. Revise el nuevo total antes de confirmar.");
        pedido();
        return;
      }
      const listo = tarea("Pedido de prueba " + id + " confirmado", "Total simulado de " + total + ". No se realizó ningún cobro.");
      listo.append(boton("Ver pedido", () => {
        cerrar();
        document.getElementById("demo").scrollIntoView();
      }));
      fin();
    });
    confirmar.disabled = !productos.some(p => p.unidades);
    caja.append(crear("strong", "Total " + total), confirmar, boton("Cerrar carrito", () => caja.remove()));
    fin();
  }

  function ensenar() {
    if (mensajes.querySelector(".asis-aporte")) {
      mensajes.querySelector(".asis-aporte input").focus();
      return;
    }
    const caja = tarea("Enseñarme algo", "Proponga una pregunta y su respuesta sobre este sitio. Sin insultos, enlaces ni datos personales. Gervasio revisará el aporte antes de entrenar la red.");
    const form = crear("form", "", "asis-aporte");
    form.autocomplete = "off";
    function campo(tipo, nombre, limite) {
      const etiqueta = crear("label", nombre);
      const control = crear(tipo, "");
      control.maxLength = limite;
      control.minLength = 6;
      control.required = true;
      etiqueta.append(control);
      form.append(etiqueta);
      return control;
    }
    const pregunta = campo("input", "Pregunta propuesta", 160);
    const respuesta = campo("textarea", "Respuesta propuesta", 320);
    const estado = crear("span", "", "asis-aviso");
    estado.setAttribute("role", "status");
    const enviar = crear("button", "Enviar a revisión");
    enviar.type = "submit";
    const cancelar = boton("Cancelar", () => caja.remove());
    form.append(estado, enviar, cancelar);
    caja.append(form);
    form.addEventListener("submit", async e => {
      e.preventDefault();
      if (enviar.disabled) return;
      if (!enProduccion) {
        estado.textContent = "Vista previa local. Solo se reciben propuestas en gervasio.sbs.";
        fin();
        return;
      }
      enviar.disabled = cancelar.disabled = pregunta.readOnly = respuesta.readOnly = true;
      estado.textContent = "Verificando…";
      try {
        const r = await fetch(api, {
          method: "POST", headers: { "Content-Type": "text/plain" },
          body: JSON.stringify({ motivo: "propuesta", pregunta: pregunta.value, respuesta: respuesta.value }),
          signal: AbortSignal.timeout(20000),
        });
        if (r.status === 204) {
          caja.replaceChildren("Gracias. Su propuesta quedó pendiente de revisión privada.");
        } else if (r.status === 422) {
          estado.textContent = "Revise ambos campos. Use frases completas y evite datos privados, enlaces y contenido ofensivo.";
        } else if (r.status === 429) {
          estado.textContent = "Demasiados intentos. Espere un minuto.";
        } else throw new Error();
      } catch {
        estado.textContent = "No pude confirmar la recepción. Vuelva a intentarlo.";
      } finally {
        enviar.disabled = cancelar.disabled = pregunta.readOnly = respuesta.readOnly = false;
        fin();
      }
    });
    fin();
    pregunta.focus({ preventScroll: true });
  }

  function ejecutar(id) {
    if (id === "navegar") explorar();
    else if (id === "simular_pedido") pedido();
    else if (id === "ensenar") ensenar();
    else return false;
    return true;
  }

  function interpretar(texto) {
    const t = texto.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
    const abrir = /^(?:por favor[ ,]*)?(?:abre|abrir|llevame|ir|ve|navega|muestrame|quiero ver)\b/.test(t);
    const compra = t.match(/^(agrega|anade|quita|saca|compra) (?:al carrito )?(?:(\d+|un|una|dos|tres|cuatro) )?(lampara|cuaderno)s?(?: aura| mapa)?(?: al carrito)?[.!]?$/);
    if (compra && tienda) {
      const indice = compra[3] === "lampara" ? 0 : 1;
      const numeros = { un: 1, una: 1, dos: 2, tres: 3, cuatro: 4 };
      const cantidad = numeros[compra[2]] ?? Number(compra[2] ?? 1);
      const cambio = ["quita", "saca"].includes(compra[1]) ? -cantidad : cantidad;
      const p = tienda.consultar().productos[indice];
      if (!cantidad || p.unidades + cambio < 0 || p.unidades + cambio > p.disponibles) {
        burbuja("bot", "Revise la cantidad. Hay " + p.disponibles + " unidades disponibles y " + p.unidades + " en el carrito.");
      } else {
        tienda.cambiar(indice, cambio);
      }
      pedido();
    } else if (compra || /simul\w* (?:\w+ ){0,3}(pedido|compra|pago)|(?:hacer|probar|realizar) (?:un |el )?pedido|carrito/.test(t)) pedido();
    else if (abrir) {
      const destino = destinos.find(([, , patron]) => patron.test(t));
      if (destino && !/[:/\\@]/.test(t)) ir(destino[1]);
      else explorar();
    } else if (/quiero ensenarte|proponer una respuesta|ensenarle al (?:bot|agente)|^ensenarte/.test(t)) ensenar();
    else if (/esta pagina|donde estoy|^navegar|^explorar/.test(t)) explorar();
    else if (/contratar(?:te|lo| a gervasio)|ofrecer\w* (?:un )?(?:trabajo|empleo)|vacante|entrevista/.test(t) && !/por que|porque/.test(t)) contactar(true);
    else if (/comunicarme|contactar(?:te|lo| a gervasio)|gmail|escribirle|cotizar|coordinar (?:un |el )?proyecto/.test(t)) contactar(false);
    else return false;
    return true;
  }

  return { menu, interpretar, ejecutar, contactar };
};
