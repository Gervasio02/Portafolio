"use strict";

(() => {
  const $ = id => document.getElementById(id);
  const { buscar, ruta, ordenar, agenda, mochila } = Algoritmos;
  const clp = n => "$" + n.toLocaleString("es-CL");
  const activar = (boton, activo) => boton.setAttribute("aria-pressed", activo);
  const fila = celdas => "<tr>" + celdas.map(c => `<td>${c}</td>`).join("") + "</tr>";
  function tabla(titulo, cabecera, filas) {
    return `<div class="tabla" tabindex="0"><table><caption>${titulo}</caption>
      <thead><tr>${cabecera.map(c => `<th scope="col">${c}</th>`).join("")}</tr></thead>
      <tbody>${filas.map(fila).join("")}</tbody></table></div>`;
  }

  // Las trazas avanzan solo a petición de la persona, sin bucles de animación.
  function recorrido(id) {
    const caja = $(id);
    caja.className = "fila pasos";
    caja.innerHTML = `<button title="Volver al inicio" aria-label="Volver al inicio">↤</button>
      <button title="Paso anterior" aria-label="Paso anterior">−</button><input type="range" min="0" aria-label="Paso">
      <button title="Paso siguiente" aria-label="Paso siguiente">+</button><button title="Ver final" aria-label="Ver final">↦</button><output></output>`;
    const [inicio, menos, rango, mas, final, estado] = caja.children;
    let dibujar;
    function ir(i) {
      rango.value = i;
      const paso = rango.valueAsNumber;
      estado.textContent = `Paso ${paso} / ${rango.max}`;
      inicio.disabled = menos.disabled = paso === 0;
      mas.disabled = final.disabled = paso === +rango.max;
      dibujar(paso);
    }
    rango.oninput = () => ir(rango.value);
    inicio.onclick = () => ir(0);
    menos.onclick = () => ir(+rango.value - 1);
    mas.onclick = () => ir(+rango.value + 1);
    final.onclick = () => ir(rango.max);
    return (maximo, pintar) => {
      rango.max = maximo;
      dibujar = pintar;
      ir(maximo);
    };
  }

  // Bodega compartida por búsqueda y voraces.
  const mapa = { ancho: 11, alto: 7 };
  const metodos = ["BFS", "A*", "Voraz"];
  const reglas = {
    BFS: "La búsqueda en anchura visita por capas, en orden de llegada. Encuentra un camino mínimo si existe.",
    "A*": "A* suma el costo recorrido y la distancia Manhattan (filas y columnas que faltan). Con estas reglas encuentra un camino mínimo.",
    Voraz: "Solo mira la distancia Manhattan al destino. Puede dar un rodeo y tampoco garantiza explorar menos celdas."
  };
  let metodo = "A*", herramienta = "Obstáculo";
  const celdas = [], recorrerRuta = recorrido("r-pasos");
  const alternativas = metodos.map(nombre => {
    const b = document.createElement("button");
    b.onclick = () => { metodo = nombre; compararRutas(); };
    $("resultados-ruta").append(b);
    return b;
  });
  function dibujarMapa(resultado, paso) {
    const { pasos, camino, visitas } = resultado;
    const vistos = new Set(pasos.slice(1, paso + 1).map(p => p.actual));
    const { frontera } = pasos[paso];
    celdas.forEach((celda, i) => {
      const inicio = i === mapa.origen, fin = i === mapa.destino;
      const k = paso === visitas ? camino.indexOf(i) : -1;
      let clase = "", marca = "", descripcion = "libre";
      if (mapa.muros.has(i)) {
        clase = "muro"; descripcion = "obstáculo";
      } else if (k >= 0) {
        clase = "ruta"; descripcion = "ruta, paso " + k;
        for (const vecino of [camino[k - 1], camino[k + 1]]) {
          clase += " " + ({ 1: "este", "-1": "oeste", 11: "sur", "-11": "norte" }[vecino - i] ?? "");
        }
      } else if (vistos.has(i)) {
        clase = "vista"; marca = "•"; descripcion = "explorada";
      } else if (frontera.includes(i)) {
        clase = "pendiente"; marca = "◇"; descripcion = "frontera";
      }
      if (inicio || fin) {
        clase += inicio ? " origen" : " destino";
        marca = inicio && fin ? "OD" : inicio ? "O" : "D";
        descripcion = inicio && fin ? "origen y destino" : inicio ? "origen" : "destino";
      }
      celda.className = clase;
      celda.firstChild.textContent = marca;
      celda.setAttribute("aria-label", `Fila ${Math.floor(i / mapa.ancho) + 1}, columna ${i % mapa.ancho + 1}, ${descripcion}`);
    });
    $("r-lectura").textContent = `${metodo} · ${paso} exploradas · ${frontera.length} en frontera`;
  }
  function compararRutas() {
    const [bfs, a, voraz] = metodos.map((nombre, j) => {
      const r = ruta(mapa, nombre), boton = alternativas[j];
      activar(boton, nombre === metodo);
      boton.innerHTML = `<strong>${nombre}</strong><span>${r.costo === null ? "Sin ruta" : r.costo + (r.costo === 1 ? " paso" : " pasos")}</span><span>${r.visitas} ${r.visitas === 1 ? "explorada" : "exploradas"}</span>`;
      if (nombre === metodo) recorrerRuta(r.visitas, paso => dibujarMapa(r, paso));
      return r;
    });
    $("criterio").textContent = reglas[metodo];
    $("r-estado").textContent = bfs.costo === null ? "Sin salida. Quita algún obstáculo para abrir un camino."
      : bfs.costo === 0 ? "El origen y el destino coinciden. Costo cero."
      : `BFS y A* llegan en ${a.costo} ${a.costo === 1 ? "paso" : "pasos"}. ` + (voraz.costo > a.costo
        ? `La búsqueda voraz necesita ${voraz.costo - a.costo} pasos más.`
        : "La búsqueda voraz también alcanza el mínimo en este mapa.");
  }
  function editar(i, agregar) {
    if (herramienta === "Obstáculo") {
      if (i === mapa.origen || i === mapa.destino) return;
      if (agregar ?? !mapa.muros.has(i)) mapa.muros.add(i);
      else mapa.muros.delete(i);
    } else {
      mapa[herramienta === "Origen" ? "origen" : "destino"] = i;
      mapa.muros.delete(i);
    }
    compararRutas();
  }
  let arrastre = null;
  window.addEventListener("pointerup", () => { arrastre = null; });
  window.addEventListener("pointercancel", () => { arrastre = null; });
  for (let y = 0; y < mapa.alto; y++) {
    const linea = document.createElement("div");
    linea.setAttribute("role", "row");
    $("rejilla").append(linea);
    for (let x = 0; x < mapa.ancho; x++) {
      const i = celdas.length;
      const c = document.createElement("div");
      c.setAttribute("role", "gridcell");
      c.tabIndex = i === 0 ? 0 : -1;
      c.append(document.createElement("span"));
      c.onfocus = () => celdas.forEach(celda => { celda.tabIndex = celda === c ? 0 : -1; });
      c.onkeydown = e => {
        const salto = { ArrowLeft: x ? -1 : 0, ArrowRight: x < mapa.ancho - 1 ? 1 : 0,
          ArrowUp: -mapa.ancho, ArrowDown: mapa.ancho }[e.key];
        if (salto !== undefined) celdas[i + salto]?.focus();
        else if (e.key === " " || e.key === "Enter") editar(i);
        else return;
        e.preventDefault();
      };
      c.onpointerdown = e => {
        if (e.button || e.pointerType !== "mouse" || herramienta !== "Obstáculo") return;
        arrastre = !mapa.muros.has(i);
        editar(i, arrastre);
      };
      c.onpointerenter = e => {
        if (arrastre !== null && e.buttons === 1) editar(i, arrastre);
      };
      c.onclick = e => {
        if (e.pointerType !== "mouse" || herramienta !== "Obstáculo" || !e.detail) editar(i);
      };
      linea.append(c);
      celdas.push(c);
    }
  }
  const herramientas = [...$("herramientas").children].slice(0, 3);
  herramientas.forEach(b => b.onclick = () => {
    herramienta = b.textContent;
    herramientas.forEach(t => activar(t, t === b));
  });
  $("r-buscar").onclick = compararRutas;
  $("r-limpiar").onclick = () => { mapa.muros.clear(); compararRutas(); };
  $("r-laberinto").onclick = () => {
    for (let intento = 0; intento < 30; intento++) {
      mapa.muros.clear();
      celdas.forEach((_, i) => {
        if (i !== mapa.origen && i !== mapa.destino && Math.random() < 0.26) mapa.muros.add(i);
      });
      if (ruta(mapa, "BFS").costo !== null) break;
    }
    compararRutas();
  };
  $("r-ejemplo").onclick = () => {
    herramientas[0].click();
    Object.assign(mapa, { origen: 44, destino: 32,
      muros: new Set([23,34,45,12,14,25,36,3,27,38,18,29,42,53,64]) });
    compararRutas();
  };
  $("r-ejemplo").click();

  const recorrerLista = recorrido("l-pasos");
  function compararLista() {
    const texto = $("datos").value.trim();
    const partes = texto ? texto.split(",").map(v => v.trim()) : [];
    if (partes.length > 20 || partes.some(v => !/^-?\d{1,4}$/.test(v))) {
      $("l-pasos").hidden = true;
      $("busquedas").textContent = "Usa hasta 20 enteros entre −9999 y 9999, separados por comas.";
      return;
    }
    $("l-pasos").hidden = false;
    const lista = partes.map(Number);
    const resultados = [false, true].map(b => buscar(lista, $("objetivo").valueAsNumber, b));
    recorrerLista(Math.max(...resultados.map(r => r.indices.length)), paso => {
      $("busquedas").innerHTML = resultados.map((r, j) => {
        const vistos = r.indices.slice(0, paso);
        const mensaje = r.requiereOrden ? "Requiere una lista ordenada. Solo se ejecutó la lineal."
          : paso < r.indices.length ? "En curso" : r.indice < 0 ? "Ausente" : "Encontrado en el índice " + r.indice;
        return `<article><h3>${j ? "Binaria · O(log n)" : "Lineal · O(n)"}</h3>
          <p>${j ? "Devuelve el primer punto medio que coincide, aunque haya otro igual antes." : "Devuelve la primera coincidencia, incluso sin ordenar."}</p>
          <div class="fichas">${lista.map((v, i) => `<span class="${vistos.includes(i) ? "leida" : ""}">${v}<small>i ${i}</small></span>`).join("") || "Lista vacía"}</div>
          <strong>${mensaje}</strong><p>${vistos.length} ${vistos.length === 1 ? "comparación" : "comparaciones"} · Índices visitados ${vistos.join(" → ") || "—"}</p></article>`;
      }).join("");
    });
  }
  $("l-form").onsubmit = e => { e.preventDefault(); compararLista(); };
  for (const [nombre, lista, valor] of [
    ["Reiniciar", "2, 4, 6, 9, 12, 18, 23, 31", 23], ["Desordenada", "5, 9, 1, 2", 1],
    ["Duplicados", "1, 3, 3, 3, 7", 3], ["Ausente", "1, 4, 7, 8", 5], ["Vacía", "", 2]
  ]) {
    const b = document.createElement("button");
    b.textContent = nombre;
    b.onclick = () => { $("datos").value = lista; $("objetivo").value = valor; compararLista(); };
    $("ejemplos-lista").append(b);
  }
  $("ejemplos-lista").firstChild.click();

  const recorrerOrden = recorrido("o-pasos");
  const fichas = (lista, posicion) => `<div class="fichas">${lista.map((o, i) =>
    `<span class="p${o.prioridad} ${i === posicion ? "leida" : ""}">${o.prioridad}<small>${o.id}</small></span>`).join("")}</div>`;
  function medir() {
    const casos = [[3, 1, 2, 1, 4, 3, 2, 1], [1, 1, 1, 2, 2, 3, 3, 4], [4, 3, 3, 2, 2, 1, 1, 1]];
    const entrada = casos[$("conjunto").selectedIndex].map((prioridad, i) => ({ id: "ABCDEFGH"[i], prioridad }));
    $("entrada-orden").innerHTML = "Entrada" + fichas(entrada);
    const datos = [
      ["Merge sort", "Estable. Al mezclar, el empate favorece a la izquierda. Típico y peor O(n log n)."],
      ["Quicksort", "Este pivote final puede invertir empates. Típico O(n log n), peor O(n²)."],
      ["Burbuja", "Estable. Solo intercambia si el primero es mayor. Típico y peor O(n²)."]
    ].map(([nombre, detalle]) => {
      const inicio = performance.now();
      for (let i = 0; i < 500; i++) ordenar(entrada, nombre, false);
      const tiempo = (performance.now() - inicio) / 500;
      return { nombre, detalle, tiempo, ...ordenar(entrada, nombre) };
    });
    recorrerOrden(Math.max(...datos.map(d => d.pasos.length - 1)), paso => {
      $("ordenamientos").innerHTML = datos.map(d => {
        const fin = paso >= d.pasos.length - 1;
        const p = d.pasos[paso] || d.pasos.at(-1);
        return `<article><h3>${d.nombre}</h3><p>${d.detalle}</p>${fichas(p.lista, p.posicion)}
          <strong>${fin ? (d.alteraEmpates ? "Alteró los empates" : "Conservó los empates") : p.accion}</strong>
          <p>${p.comparaciones} comparaciones · ${p.escrituras} escrituras</p>
          <small>Total medio ≈ ${(1000 * d.tiempo).toFixed(2)} µs</small></article>`;
      }).join("");
    });
  }
  $("conjunto").onchange = $("medir").onclick = medir;
  $("o-reset").onclick = () => { $("conjunto").selectedIndex = 0; medir(); };

  const hora = h => String(h).padStart(2, "0") + ":00";
  function planificar(ingresos) {
    activar($("cantidad"), !ingresos);
    activar($("ingresos"), ingresos);
    const datos = [[9,11,35000], [9,10,12000], [10,11,12000]];
    if ($("jornada").selectedIndex) datos.push([11,13,19000], [12,14,38000], [13,14,13000], [14,15,11000]);
    const reservas = datos.map(([inicio, fin, precio], i) => ({ inicio, fin, precio, id: "ABCDEFG"[i] }));
    const { lista, voraz, ponderada, tabla: pasos } = agenda(reservas);
    const elegidas = ingresos ? ponderada : voraz;
    $("planes").innerHTML = [voraz, ponderada].map((plan, j) => `
      <article class="${plan === elegidas ? "activo" : ""}"><h3>${j ? "Dinámica · Ingresos" : "Voraz · Cantidad"}</h3>
      <strong>${plan.length} ${plan.length === 1 ? "reserva" : "reservas"} · ${clp(plan.reduce((s, r) => s + r.precio, 0))} CLP</strong>
      <p>Selección · ${plan.map(r => r.id).join(" + ")}</p></article>`).join("");
    $("decisiones").innerHTML = `<p class="nota">${ingresos
      ? "Comparo el precio más el mejor ingreso compatible anterior con lo ganado al excluir esta reserva. Retrocedo por las decisiones ganadoras para reconstruir el plan. Si empatan, excluyo."
      : "Elijo la reserva compatible que termina antes. Si empatan, tomo la que empieza más tarde. Así maximizo la cantidad en una cancha, aunque puedo perder ingresos."}</p>`
      + tabla("Reservas por hora de término", ["ID", "Horario", "Precio", "Selección"], lista.map(r => [
        r.id, hora(r.inicio) + "–" + hora(r.fin), clp(r.precio), elegidas.includes(r) ? "✓ Elegida" : "Descartada"
      ]))
      + tabla("Programación dinámica · Mejor ingreso acumulado en CLP", ["ID", "Incluir", "Excluir", "Decisión parcial", "Mejor"], pasos.map((p, i) => [
        lista[i].id, clp(lista[i].precio) + " + " + clp(p.incluir - lista[i].precio) + " = " + clp(p.incluir),
        clp(p.excluir), p.incluir > p.excluir ? "Incluir" : "Excluir", clp(p.mejor)
      ]));
  }
  $("cantidad").onclick = () => planificar(false);
  $("ingresos").onclick = () => planificar(true);
  $("jornada").onchange = () => planificar($("ingresos").getAttribute("aria-pressed") === "true");
  $("a-reset").onclick = () => { $("jornada").selectedIndex = 0; planificar(false); };

  const items = [{ nombre: "Lector", costo: 8, beneficio: 12 },
    { nombre: "Carro", costo: 6, beneficio: 10 }, { nombre: "Balanza", costo: 4, beneficio: 7 }];
  function equipar() {
    const p = $("credito").valueAsNumber;
    const { elegidos, maximo, tabla: filas } = mochila(items, p);
    $("saldo").textContent = p;
    const columnas = [...new Set([0, 4, 6, 8, 10, p].filter(v => v <= p))];
    $("mochila").innerHTML = `<p class="nota">Beneficio máximo de ${maximo} puntos · Gasto de ${elegidos.reduce((s, r) => s + r.costo, 0)} créditos</p>`
      + tabla("Compras", ["Artículo", "Costo", "Beneficio", "Elegido"], items.map(r => [
        r.nombre, r.costo, r.beneficio, elegidos.includes(r) ? "Sí" : "No"
      ])) + "<p>Cada fila agrega una opción. Comparo omitirla con comprarla y aprovechar el saldo en la fila anterior. Así nunca cuento dos veces el mismo artículo.</p>"
      + tabla("Beneficio máximo por presupuesto", ["Opciones", ...columnas], filas.map((f, i) => [
        i ? "+ " + items[i - 1].nombre : "Ninguna", ...columnas.map(c => f[c])
      ]));
  }
  $("credito").oninput = equipar;
  $("m-reset").onclick = () => { $("credito").value = 10; equipar(); };
  equipar();

  const vistas = {
    busqueda: ["bodega", "lista"], orden: ["ordenes"], voraces: ["agenda", "bodega", "reparto"],
    dinamica: ["agenda", "presupuesto"], probabilidad: ["juego"]
  };
  const titulos = { bodega: "Rutas en la bodega", lista: "Buscar en una lista", ordenes: "Órdenes de trabajo",
    agenda: "Reservas de una cancha", presupuesto: "Mochila 0/1", juego: "Tres en raya", reparto: "Rutas de reparto" };
  // Para qué le sirve cada experimento a una empresa.
  const empresa = {
    bodega: "un operario o un robot de bodega recorre menos metros por pedido, aunque haya pasillos bloqueados.",
    lista: "encontrar un producto o un cliente entre miles sin revisar el listado completo cada vez.",
    ordenes: "que el taller vea primero lo urgente y no se pierda el orden de llegada entre trabajos iguales.",
    agenda: "elegir qué reservas aceptar cuando se topan de horario, para atender más o para ganar más.",
    presupuesto: "decidir qué proyectos o compras entran en un presupuesto fijo y dan el mayor beneficio.",
    reparto: "el furgón hace las mismas entregas con menos kilómetros, menos combustible y menos horas.",
    juego: "probar miles de futuros posibles antes de decidir, como al estimar plazos, stock o riesgos."
  };
  const familias = [...$("familias").children];
  function abrir(familia) {
    Partida.cancelar();
    familias.forEach(b => activar(b, b.dataset.familia === familia));
    const escenas = vistas[familia];
    function ver(id) {
      Object.keys(titulos).forEach(k => { $(k).hidden = k !== id; });
      $("titulo").textContent = titulos[id];
      const etiqueta = document.createElement("strong");
      etiqueta.textContent = "En una empresa: ";
      $("empresa").replaceChildren(etiqueta, empresa[id]);
      [...$("escenas").children].forEach(b => activar(b, b.dataset.id === id));
      if (id === "bodega") {
        metodo = familia === "voraces" ? "Voraz" : "A*";
        compararRutas();
      }
      if (id === "agenda") planificar(familia === "dinamica");
      if (id === "ordenes") medir();
    }
    $("escenas").replaceChildren();
    if (escenas.length > 1) {
      for (const id of escenas) {
        const boton = document.createElement("button");
        boton.dataset.id = id;
        boton.textContent = { bodega: "Bodega", lista: "Lista", agenda: "Agenda", presupuesto: "Presupuesto", reparto: "Reparto" }[id];
        boton.onclick = () => ver(id);
        $("escenas").append(boton);
      }
    }
    ver(escenas[0]);
  }
  familias.forEach(b => b.onclick = () => abrir(b.dataset.familia));
  abrir("busqueda");
})();
