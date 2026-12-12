"use strict";

// Corrida simulada del bot de facturas: cola de empresas, reintentos con
// pausas crecientes (aceleradas 10x) y deduplicación por huella. Todo es
// inventado y corre en el navegador.

(() => {
  const lista = document.getElementById("sim-empresas");
  const bitacora = document.getElementById("sim-bitacora");
  const boton = document.getElementById("sim-correr");
  const cortes = document.getElementById("sim-cortes");
  const EMPRESAS = [
    { nombre: "Comercial Norte", docs: 4 },
    { nombre: "Distribuidora Sur", docs: 0 },
    { nombre: "Servicios Centro", docs: 6 },
  ];
  const PAUSAS = [2, 4, 8, 16, 30];
  const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
  const hora = () => new Date().toLocaleTimeString("es-CL", { hour12: false });
  const anotar = (texto) => {
    bitacora.textContent += `\n${hora()}  ${texto}`;
    bitacora.scrollTop = bitacora.scrollHeight;
  };
  const filas = new Map();
  const estado = (e, texto, clase) => {
    const li = filas.get(e.nombre);
    li.dataset.estado = clase;
    li.querySelector("span").textContent = texto;
  };

  boton.addEventListener("click", async () => {
    boton.disabled = true;
    lista.replaceChildren();
    filas.clear();
    for (const e of EMPRESAS) {
      const li = document.createElement("li");
      li.innerHTML = "<strong></strong><span>En cola</span>";
      li.querySelector("strong").textContent = e.nombre;
      li.dataset.estado = "cola";
      lista.append(li);
      filas.set(e.nombre, li);
    }
    bitacora.textContent = `${hora()}  Inicio de la corrida: ${EMPRESAS.length} empresas en la cola.`;
    const cola = EMPRESAS.map((e) => ({ ...e, intentos: 0 }));
    // Con cortes, la tercera empresa falla dos veces antes de responder.
    const fallas = new Map([["Servicios Centro", cortes.checked ? 2 : 0]]);
    const entregados = new Set();
    while (cola.length) {
      const e = cola.shift();
      e.intentos += 1;
      estado(e, `Revisando (intento ${e.intentos})`, "activa");
      anotar(`${e.nombre}: solicito el reporte de facturas recibidas.`);
      await esperar(700);
      const quedan = fallas.get(e.nombre) || 0;
      if (quedan > 0) {
        fallas.set(e.nombre, quedan - 1);
        const pausa = PAUSAS.at(Math.min(e.intentos - 1, PAUSAS.length - 1));
        anotar(`${e.nombre}: el portal no respondió. Vuelve al final de la cola; pausa de ${pausa} s.`);
        estado(e, `Error recuperable · reintento en ${pausa} s`, "error");
        cola.push(e);
        await esperar(pausa * 100);
        continue;
      }
      if (!e.docs) {
        anotar(`${e.nombre}: búsqueda vacía confirmada. Empresa completa.`);
        estado(e, "Completa · sin facturas nuevas", "ok");
        continue;
      }
      let nuevos = 0;
      for (let k = 0; k < e.docs; k++) {
        const huella = `${e.nombre}-${k % 5}`; // un documento repetido en el reporte
        if (entregados.has(huella)) continue;
        entregados.add(huella);
        nuevos += 1;
      }
      const repetidos = e.docs - nuevos;
      anotar(`${e.nombre}: ${e.docs} XML descargados, ${nuevos} nuevos${repetidos ? `, ${repetidos} repetido(s) descartado(s) por huella` : ""}.`);
      estado(e, `Completa · ${nuevos} facturas entregadas`, "ok");
    }
    anotar("Segunda lectura del menú: sin empresas nuevas. Corrida exitosa, 0 pendientes.");
    boton.disabled = false;
  });
})();
