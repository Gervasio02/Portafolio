"use strict";

const producto = document.querySelector("#Datos_ProductoId");
const bodega = document.querySelector("#Datos_BodegaId, #Datos_OrigenId");
const destino = document.querySelector("#Datos_DestinoId");
const cantidad = document.querySelector("#Datos_Cantidad");
const costo = document.querySelector("#Datos_CostoUnitario");
const contado = document.querySelector("#Datos_Contado");
const saldoVisto = document.querySelector("#Datos_SaldoVisto");
const estado = document.querySelector("#disponibilidad");
const total = document.querySelector("#total-entrada");
const diferencia = document.querySelector("#diferencia");
const numero = new Intl.NumberFormat("es-CL");
const pesos = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 2, minimumFractionDigits: 0 });
let saldo = null;
let consulta;

// Mismas reglas que MontoChileno en el servidor: «1.250» son mil doscientos cincuenta.
function leerMonto(texto) {
    const limpio = texto.replace(/[$\s]/g, "");
    if (/^[1-9]\d{0,2}(\.\d{3})+(,\d*)?$/.test(limpio)) return Number(limpio.replaceAll(".", "").replace(",", "."));
    if (/^\d+(,\d*)?$/.test(limpio)) return Number(limpio.replace(",", "."));
    if (/^\d+\.\d*$/.test(limpio)) return Number(limpio);
    return NaN;
}

function describir() {
    const unidades = Number(cantidad?.value);
    if (total) {
        const monto = leerMonto(costo.value);
        const listo = unidades > 0 && monto > 0;
        let texto = listo ? `Total de la entrada: ${pesos.format(unidades * monto)}, a ${pesos.format(monto)} cada unidad.` : "";
        if (listo && saldo?.costoPromedio > 0) {
            const razon = monto / saldo.costoPromedio;
            if (razon > 2 || razon < 0.5) {
                texto += ` Ojo: el promedio actual es ${pesos.format(saldo.costoPromedio)}. Revisa que el costo sea por unidad.`;
            }
        }
        total.textContent = texto;
    }
    if (diferencia) {
        const hay = saldo && contado.value !== "";
        const delta = hay ? Number(contado.value) - saldo.cantidad : 0;
        diferencia.textContent = !hay ? ""
            : delta === 0 ? "Coincide con el sistema: no hay nada que corregir."
                : `${delta > 0 ? "Sobran" : "Faltan"} ${numero.format(Math.abs(delta))} (${saldo.unidad}) respecto del sistema.`;
    }
}

async function consultarDisponibilidad() {
    consulta?.abort();
    saldo = null;
    if (saldoVisto) saldoVisto.value = "";
    if (!producto.value || !bodega.value) {
        estado.textContent = "Elige el producto y la bodega para ver cuántas unidades hay.";
        describir();
        return;
    }

    const solicitud = new AbortController();
    consulta = solicitud;
    const url = new URL(location.pathname, location.origin);
    url.searchParams.set("handler", "Disponibilidad");
    url.searchParams.set("productoId", producto.value);
    url.searchParams.set("bodegaId", bodega.value);
    estado.textContent = "Consultando unidades disponibles…";

    try {
        const respuesta = await fetch(url, { signal: solicitud.signal, headers: { Accept: "application/json" } });
        if (!respuesta.ok || respuesta.redirected) throw new Error("Consulta no disponible");
        const datos = await respuesta.json();
        if (solicitud.signal.aborted) return;
        saldo = datos;
        if (saldoVisto) saldoVisto.value = datos.cantidad;
        estado.textContent = datos.cantidad > 0
            ? `Hay ${numero.format(datos.cantidad)} (${datos.unidad}) en esta bodega, a ${pesos.format(datos.costoPromedio)} promedio.`
            : "No hay unidades de este producto en esta bodega.";
        describir();
    } catch {
        if (!solicitud.signal.aborted) {
            estado.textContent = "No se pudo consultar la cantidad. Puedes comprobarla en Bodegas.";
        }
    }
}

// El destino no puede ser la misma bodega de origen.
function bloquearOrigen() {
    if (!destino) return;
    for (const opcion of destino.options) opcion.disabled = opcion.value !== "" && opcion.value === bodega.value;
    if (destino.selectedOptions[0]?.disabled) destino.value = "";
}

producto.addEventListener("change", consultarDisponibilidad);
bodega.addEventListener("change", () => { bloquearOrigen(); consultarDisponibilidad(); });
for (const campo of [cantidad, costo, contado]) campo?.addEventListener("input", describir);
bloquearOrigen();
consultarDisponibilidad();
