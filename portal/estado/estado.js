"use strict";

// Página de estado: mide desde el navegador cuánto tarda cada app en
// responder su ruta de salud. Las tres herramientas de labs comparten
// servidor, así que se miden una sola vez como «Laboratorios».

(() => {
  const registro = window.APPS_PORTAFOLIO;
  if (!registro) return;
  const lista = document.getElementById("lista");
  const resumen = document.getElementById("resumen");
  const boton = document.getElementById("comprobar");
  const LIMITE = 60_000;

  const filas = [];
  const vistas = new Set();
  for (const [id, app] of Object.entries(registro.apps)) {
    if (vistas.has(app.salud)) continue;
    vistas.add(app.salud);
    const esLabs = app.salud.includes("//labs-");
    filas.push({ id, salud: app.salud, nombre: esLabs ? "Laboratorios" : app.nombre, detalle: esLabs ? "DataLab · DocFlow · CloudOps" : app.stack });
  }

  // Filas armadas con nodos (sin innerHTML): los textos vienen de apps.js.
  const crear = (etiqueta, clase, texto) => {
    const nodo = document.createElement(etiqueta);
    if (clase) nodo.className = clase;
    if (texto) nodo.textContent = texto;
    return nodo;
  };
  for (const fila of filas) {
    const li = crear("li", "estado-fila");
    const info = crear("div", "estado-info");
    const enlace = crear("a", "estado-nombre", fila.nombre);
    enlace.href = `../cargando/?app=${encodeURIComponent(fila.id)}`;
    info.append(enlace, crear("span", "estado-detalle", fila.detalle));
    fila.indicador = crear("span", "estado-indicador", "Pendiente");
    fila.indicador.dataset.estado = "pendiente";
    fila.tiempo = crear("span", "estado-tiempo", "–");
    const medida = crear("div", "estado-medida");
    medida.append(fila.indicador, fila.tiempo);
    fila.barra = crear("span", "estado-barra");
    const pista = crear("div", "estado-pista");
    pista.setAttribute("aria-hidden", "true");
    pista.append(fila.barra);
    li.append(info, medida, pista);
    lista.append(li);
  }

  const formatear = (ms) => (ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toLocaleString("es-CL", { maximumFractionDigits: 1 })} s`);

  const medir = async (fila) => {
    fila.indicador.dataset.estado = "midiendo";
    fila.indicador.textContent = "Midiendo…";
    fila.tiempo.textContent = "…";
    const control = new AbortController();
    const temporizador = setTimeout(() => control.abort(), LIMITE);
    const inicio = performance.now();
    let ok = true;
    try {
      await fetch(fila.salud, { mode: "no-cors", cache: "no-store", signal: control.signal });
    } catch {
      ok = false;
    } finally {
      clearTimeout(temporizador);
    }
    const ms = performance.now() - inicio;
    fila.ms = ok ? ms : null;
    if (!ok) {
      fila.indicador.dataset.estado = "caida";
      fila.indicador.textContent = "Sin respuesta";
      fila.tiempo.textContent = "–";
    } else {
      const frio = ms > 4000;
      fila.indicador.dataset.estado = frio ? "fria" : "lista";
      fila.indicador.textContent = frio ? "Encendida recién" : "En línea";
      fila.tiempo.textContent = formatear(ms);
      try {
        sessionStorage.setItem(`despierta:${fila.salud}`, String(Date.now()));
      } catch {
        /* sin almacenamiento */
      }
    }
    return ok;
  };

  // Las barras se comparan contra la medición más lenta de la ronda.
  const pintarBarras = () => {
    const tiempos = filas.map((f) => f.ms).filter((ms) => ms != null);
    const maximo = Math.max(1, ...tiempos);
    for (const fila of filas) {
      fila.barra.style.transform = `scaleX(${fila.ms == null ? 0 : Math.max(0.02, fila.ms / maximo)})`;
      fila.barra.dataset.estado = fila.indicador.dataset.estado;
    }
  };

  const comprobar = async () => {
    boton.disabled = true;
    resumen.textContent = "Comprobando…";
    const resultados = await Promise.all(filas.map(medir));
    pintarBarras();
    const arriba = resultados.filter(Boolean).length;
    const hora = new Intl.DateTimeFormat("es-CL", { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).format(new Date());
    resumen.textContent = `${arriba} de ${filas.length} servicios responden · medido a las ${hora}`;
    boton.disabled = false;
  };

  boton.addEventListener("click", comprobar);
  comprobar();

  // Historial de 30 días desde labs (agregado, sin datos de visitantes).
  const historia = document.getElementById("historia");
  const NOMBRES = { labs: "Laboratorios" };
  for (const app of Object.values(registro.apps)) NOMBRES[registro.servicioDe(app.salud)] ??= app.nombre;
  const fechaCorta = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString("es-CL", { day: "numeric", month: "short" });
  fetch(`${registro.api}/api/publico/disponibilidad`, { signal: AbortSignal.timeout ? AbortSignal.timeout(40000) : undefined })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
    .then((datos) => {
      const servicios = Object.entries(datos.servicios);
      historia.replaceChildren();
      if (!servicios.length) {
        historia.append(crear("p", "historia-vacia", "Todavía no hay mediciones guardadas: el historial se llena con cada visita."));
        return;
      }
      for (const [servicio, d] of servicios) {
        const fila = crear("div", "historia-fila");
        const info = crear("div", "historia-info");
        info.append(
          crear("strong", null, NOMBRES[servicio] || servicio),
          crear("span", null, `${d.disponibilidad.toLocaleString("es-CL")} % · ${d.mediciones} mediciones${d.mediana_ms ? ` · ${formatear(d.mediana_ms)} despierta` : ""}${d.arranques_en_frio ? ` · ${d.arranques_en_frio} arranques en frío` : ""}`),
        );
        const barras = crear("div", "historia-barras");
        barras.setAttribute("role", "img");
        barras.setAttribute("aria-label", `${NOMBRES[servicio] || servicio}: ${d.disponibilidad} % de respuestas en 30 días`);
        for (const dia of d.dias) {
          const clase = !dia.mediciones ? "h-sin" : dia.ok === dia.mediciones ? "h-ok" : dia.ok ? "h-parcial" : "h-caida";
          const b = crear("span", clase);
          b.title = `${fechaCorta(dia.dia)}: ${dia.mediciones ? `${dia.ok} de ${dia.mediciones} respondieron` : "sin mediciones"}`;
          barras.append(b);
        }
        fila.append(info, barras);
        historia.append(fila);
      }
    })
    .catch(() => {
      historia.replaceChildren(crear("p", "historia-vacia", "No pude traer el historial ahora (labs puede estar despertando). Recarga en unos segundos."));
    });
})();
