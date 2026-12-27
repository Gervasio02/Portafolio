"use strict";

// Muestra cómo queda el rack antes de guardar. El servidor vuelve a calcular y validar todo al recibir la hoja.
const campo = (id) => document.getElementById(`Datos_${id}`);
const producto = campo("ProductoId");
const origen = campo("BodegaId") ?? campo("OrigenId");
const destino = campo("DestinoId");
const cantidad = campo("Cantidad");
const costo = campo("CostoUnitario");
const contado = campo("Contado");
const saldoVisto = campo("SaldoVisto");
const lectura = document.getElementById("lectura");
const panel = document.querySelector(".queda");
const saldosLado = document.querySelector(".saldos-lado");
const tipo = panel.dataset.tipo;
const numero = new Intl.NumberFormat("es-CL");
const pesos = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 2, minimumFractionDigits: 0 });
const saldos = { origen: null, destino: null };
const consultas = {};
const fallas = {};

// Mismas reglas que MontoChileno en el servidor: «1.250» son mil doscientos cincuenta.
function leerMonto(texto) {
    const limpio = texto.replace(/[$\s]/g, "");
    if (/^[1-9]\d{0,2}(\.\d{3})+(,\d*)?$/.test(limpio)) return Number(limpio.replaceAll(".", "").replace(",", "."));
    if (/^\d+(,\d*)?$/.test(limpio)) return Number(limpio.replace(",", "."));
    if (/^\d+\.\d*$/.test(limpio)) return Number(limpio);
    return NaN;
}

function leerUnidades(control, minimo) {
    const valor = Number(control.value);
    return control.value !== "" && Number.isInteger(valor) && valor >= minimo ? valor : null;
}

function trazo(clase, desde, hasta) {
    const camino = document.createElementNS("http://www.w3.org/2000/svg", "path");
    camino.setAttribute("class", clase);
    let d = "";
    for (let i = desde; i < hasta; i++) d += `M${(i % 10) * 16 + 1} ${(1 - Math.floor(i / 10)) * 14 + 1}h14v13h-14z`;
    camino.setAttribute("d", d);
    return camino;
}

// Veinte cajas equivalen a la cifra mayor: se ve lo que se mantiene, lo que entra y lo que se va.
function dibujar(hueco, ahora, queda) {
    const mayor = Math.max(ahora, queda);
    const cajas = (n) => (n <= 0 ? 0 : Math.max(1, Math.round((n * 20) / mayor)));
    const firme = cajas(Math.min(ahora, queda));
    const total = ahora === queda ? firme : Math.max(firme + 1, cajas(mayor));
    const inicio = Math.min(firme, total === 21 ? 19 : firme);
    hueco.querySelector(".cajas").replaceChildren(
        trazo("caja", 0, inicio),
        trazo(queda > ahora ? "caja-entra" : "caja-falta", inicio, Math.min(20, total)));
}

function pintar(nombre, selector, cambio, rotulo) {
    const hueco = panel.querySelector(`[data-hueco="${nombre}"]`);
    if (!hueco) return;
    const saldo = saldos[nombre];
    hueco.hidden = !saldo;
    if (!saldo) return;
    const queda = saldo.cantidad + (cambio ?? 0);
    hueco.querySelector("h3").textContent = selector.selectedOptions[0].text;
    dibujar(hueco, saldo.cantidad, Math.max(0, queda));
    hueco.querySelector(".cartela").textContent = queda < 0 ? "No alcanza" : numero.format(queda);
    hueco.querySelector("[data-ahora]").textContent = `${numero.format(saldo.cantidad)} ${saldo.unidad}`;
    hueco.querySelector("[data-cambio-nombre]").textContent = rotulo;
    hueco.querySelector("[data-cambio]").textContent = cambio === null ? "Falta anotar" : `${cambio > 0 ? "+" : ""}${numero.format(cambio)}`;
    hueco.querySelector("[data-queda]").textContent = queda < 0 ? `Faltan ${numero.format(-queda)}` : numero.format(queda);
    hueco.classList.toggle("no-alcanza", queda < 0);
}

function describir() {
    const { origen: saldo } = saldos;
    panel.hidden = !saldo && !saldos.destino;
    if (fallas.origen) {
        lectura.textContent = "No se pudo consultar el saldo. Puedes comprobarlo en Bodegas y guardar igual.";
        return;
    }
    const texto = [];
    if (!saldo) {
        pintar("destino", destino, null, "Llega");
        lectura.textContent = "Elige el producto y la bodega para ver cómo queda el saldo.";
        return;
    }

    if (tipo === "conteo") {
        const hay = leerUnidades(contado, 0);
        const delta = hay === null ? null : hay - saldo.cantidad;
        pintar("origen", origen, delta, delta > 0 ? "Sobra" : "Falta");
        texto.push(delta === null ? `El sistema dice ${numero.format(saldo.cantidad)} (${saldo.unidad}).`
            : delta === 0 ? "Coincide con el sistema: no hay nada que corregir."
                : `${delta > 0 ? "Sobran" : "Faltan"} ${numero.format(Math.abs(delta))} (${saldo.unidad}) respecto del sistema. El saldo quedará en ${numero.format(hay)}.`);
    } else {
        const unidades = leerUnidades(cantidad, 1);
        const signo = tipo === "entrada" ? 1 : -1;
        pintar("origen", origen, unidades === null ? null : signo * unidades, signo > 0 ? "Entra" : "Sale");
        if (destino) pintar("destino", destino, unidades, "Llega");
        const queda = saldo.cantidad + signo * (unidades ?? 0);
        if (unidades === null) texto.push(`Ahora hay ${numero.format(saldo.cantidad)} (${saldo.unidad}).`);
        else if (queda < 0) texto.push(`No alcanza: hay ${numero.format(saldo.cantidad)} (${saldo.unidad}) y quieres sacar ${numero.format(unidades)}.`);
        else texto.push(`Hay ${numero.format(saldo.cantidad)} y van a quedar ${numero.format(queda)} (${saldo.unidad}).`);
        if (costo) {
            const monto = leerMonto(costo.value);
            if (unidades !== null && monto > 0) {
                const promedio = (saldo.cantidad * saldo.costoPromedio + unidades * monto) / queda;
                texto.push(`La recepción suma ${pesos.format(unidades * monto)}${saldo.cantidad > 0 ? ` y el costo promedio pasa de ${pesos.format(saldo.costoPromedio)} a ${pesos.format(promedio)}` : ""}.`);
                const razon = monto / saldo.costoPromedio;
                if (saldo.costoPromedio > 0 && (razon > 2 || razon < 0.5)) texto.push("Ojo: es muy distinto del promedio actual. Revisa que el costo sea por unidad.");
            }
        }
    }
    lectura.textContent = texto.join(" ");
}

async function consultar(nombre, selector) {
    if (!selector) return;
    consultas[nombre]?.abort();
    saldos[nombre] = null;
    fallas[nombre] = false;
    if (nombre === "origen" && saldoVisto) saldoVisto.value = "";
    if (!producto.value || !selector.value) {
        describir();
        return;
    }

    const solicitud = new AbortController();
    consultas[nombre] = solicitud;
    const url = new URL(location.pathname, location.origin);
    url.searchParams.set("handler", "Disponibilidad");
    url.searchParams.set("productoId", producto.value);
    url.searchParams.set("bodegaId", selector.value);
    try {
        const respuesta = await fetch(url, { signal: solicitud.signal, headers: { Accept: "application/json" } });
        if (!respuesta.ok || respuesta.redirected) throw new Error("Consulta no disponible");
        const datos = await respuesta.json();
        if (solicitud.signal.aborted) return;
        saldos[nombre] = datos;
        if (nombre === "origen" && saldoVisto) saldoVisto.value = datos.cantidad;
    } catch {
        if (solicitud.signal.aborted) return;
        fallas[nombre] = true;
    }
    describir();
}

// El destino no puede ser la misma bodega de origen.
function bloquearOrigen() {
    if (!destino) return;
    for (const opcion of destino.options) opcion.disabled = opcion.value !== "" && opcion.value === origen.value;
    if (destino.selectedOptions[0]?.disabled) destino.value = "";
}

producto.addEventListener("change", () => {
    // La lista lateral viene del servidor para un producto: con otro dejaría de ser cierta.
    if (saldosLado) saldosLado.hidden = saldosLado.dataset.producto !== producto.value;
    consultar("origen", origen);
    consultar("destino", destino);
});
origen.addEventListener("change", () => {
    bloquearOrigen();
    consultar("origen", origen);
    consultar("destino", destino);
});
destino?.addEventListener("change", () => consultar("destino", destino));
for (const control of [cantidad, costo, contado]) control?.addEventListener("input", describir);
bloquearOrigen();
consultar("origen", origen);
consultar("destino", destino);
