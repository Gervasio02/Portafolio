"use strict";

// Precalentamiento de las apps en Azure Container Apps.
// Las apps se apagan sin tráfico (escala a cero) para no generar costos.
// Al abrir una página del portafolio se envía una petición liviana a la ruta
// de salud de cada app enlazada, de modo que el servidor ya esté despierto
// cuando el visitante haga clic. Cada elemento con [data-salud] muestra el
// estado en un indicador [data-estado] dentro de él.
//
// Si el visitante abre una app que todavía no responde, en vez de mandarlo a
// una pantalla en blanco se le muestra cargando/: una pantalla de espera que
// lo lleva a la app apenas responde. Requiere apps.js antes de este archivo.

(() => {
  const TIEMPO_MAXIMO = 60_000; // un arranque en frío tarda ~30 s
  const VIGENCIA = 4 * 60_000; // una app que respondió hace poco sigue despierta
  // La versión en inglés (/en/) usa sus propios textos; la pantalla de espera sigue en español.
  const textos = document.documentElement.lang.startsWith("en")
    ? { despertando: "Waking the server…", lista: "Online", error: "No response yet" }
    : { despertando: "Despertando servidor…", lista: "En línea", error: "Sin respuesta por ahora" };

  // Carpeta raíz del portal, calculada desde este mismo script para que
  // funcione igual en la portada y en páginas interiores (../).
  const script = document.currentScript;
  const raiz = script ? new URL(".", script.src) : new URL("./", location.href);

  const memoria = {
    leer(url) {
      try {
        return Number(sessionStorage.getItem(`despierta:${url}`)) || 0;
      } catch {
        return 0;
      }
    },
    guardar(url) {
      try {
        sessionStorage.setItem(`despierta:${url}`, String(Date.now()));
      } catch {
        /* sin almacenamiento: no pasa nada */
      }
    },
  };

  const pintar = (elemento, estado) => {
    const indicador = elemento.querySelector("[data-estado]");
    if (!indicador) return;
    indicador.dataset.estado = estado;
    indicador.textContent = textos[estado];
  };

  // Cada visita aporta, una vez por servicio, cuánto tardó en responder: así
  // /estado muestra un historial real sin despertar las apps por su cuenta.
  // Solo se envía el servicio, si respondió y los milisegundos.
  //
  // La medición no es parte de la carga de la página: se junta en una cola y
  // sale en UNA petición cuando terminan todos los pings (para entonces labs,
  // que la recibe, suele estar despierto) o al salir de la página. Antes salía
  // una petición por servicio apenas cargaba la página y todas esperaban el
  // arranque en frío de labs (~11 s), lo que las auditorías marcaban como
  // ERR_TIMED_OUT.
  const pendientes = new Map();
  const reportar = (salud, ok, ms) => {
    const registro = window.APPS_PORTAFOLIO;
    if (!registro || !/^https:/.test(location.protocol)) return;
    const servicio = registro.servicioDe(salud);
    try {
      if (sessionStorage.getItem(`medido:${servicio}`)) return;
      sessionStorage.setItem(`medido:${servicio}`, "1");
    } catch {
      return;
    }
    pendientes.set(servicio, { servicio, ok, ms: Math.round(ms) });
  };

  const enviarMediciones = (alSalir = false) => {
    const registro = window.APPS_PORTAFOLIO;
    if (!registro || !pendientes.size) return;
    const url = `${registro.api}/api/publico/medicion`;
    const cuerpo = JSON.stringify({ mediciones: [...pendientes.values()] });
    pendientes.clear();
    if (alSalir && navigator.sendBeacon) {
      navigator.sendBeacon(url, new Blob([cuerpo], { type: "text/plain" }));
      return;
    }
    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: cuerpo,
      keepalive: true,
      signal: AbortSignal.timeout ? AbortSignal.timeout(20_000) : undefined,
    }).catch(() => {
      // Si labs no responde, esta medición se pierde: no se reintenta para no
      // sumar carga. El historial de /estado lo refleja como días sin datos.
    });
  };

  // Se envía cuando ya no quedan pings en curso, y nunca antes del «load».
  let enCurso = 0;
  const programarEnvio = () => {
    if (enCurso || !pendientes.size) return;
    const enviar = () => ("requestIdleCallback" in window ? requestIdleCallback(() => enviarMediciones(), { timeout: 3000 }) : setTimeout(enviarMediciones, 0));
    if (document.readyState === "complete") enviar();
    else addEventListener("load", enviar, { once: true });
  };
  addEventListener("pagehide", () => enviarMediciones(true));

  const comprobar = (url, signal) =>
    window.APPS_PORTAFOLIO
      ? window.APPS_PORTAFOLIO.comprobar(url, signal)
      : fetch(url, { mode: "no-cors", cache: "no-store", signal }).then(() => true);

  // Un solo ping por URL aunque aparezca varias veces en la página.
  const pings = new Map();
  const estados = new Map();
  const despertar = (url) => {
    if (!pings.has(url)) {
      if (Date.now() - memoria.leer(url) < VIGENCIA) estados.set(url, "lista");
      const control = new AbortController();
      const temporizador = setTimeout(() => control.abort(), TIEMPO_MAXIMO);
      const inicio = performance.now();
      enCurso += 1;
      pings.set(
        url,
        comprobar(url, control.signal)
          .then((responde) => {
            if (!responde) throw new Error("La app contestó con un error");
            memoria.guardar(url);
            reportar(url, true, performance.now() - inicio);
            return "lista";
          })
          .catch(() => {
            reportar(url, false, 0);
            return "error";
          })
          .then((estado) => {
            estados.set(url, estado);
            return estado;
          })
          .finally(() => {
            clearTimeout(temporizador);
            enCurso -= 1;
            programarEnvio();
          }),
      );
    }
    return pings.get(url);
  };

  // Se expone para que el catálogo pueda volver a pintar tras filtrar.
  window.despertarApps = (contenedor = document) => {
    for (const elemento of contenedor.querySelectorAll("[data-salud]")) {
      const url = elemento.dataset.salud;
      despertar(url);
      pintar(elemento, estados.get(url) === "lista" ? "lista" : "despertando");
      pings.get(url).then((estado) => pintar(elemento, estado));
    }
  };

  // Un clic en una app dormida pasa por la pantalla de espera.
  const registro = window.APPS_PORTAFOLIO;
  document.addEventListener("click", (evento) => {
    if (!registro || evento.defaultPrevented || evento.button !== 0) return;
    if (evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey) return;
    const enlace = evento.target.closest("a[href]");
    if (!enlace) return;
    const id = registro.idDeEnlace(enlace.href);
    if (!id) return;
    const app = registro.apps[id];
    despertar(app.salud);
    if (estados.get(app.salud) === "lista") return; // ya responde: directo

    evento.preventDefault();
    const espera = new URL("cargando/", raiz);
    espera.searchParams.set("app", id);
    if (enlace.target === "_blank") {
      window.open(espera.href, "_blank", "noopener");
    } else {
      location.href = espera.href;
    }
  });

  window.despertarApps();
})();
