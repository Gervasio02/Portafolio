"use strict";

// Guía por rol: una orden de trabajo al pie de la página. El avance vive en este navegador
// y vale para una sola copia de práctica: con una copia nueva se ofrece otra vez.
(() => {
    const orden = document.getElementById("guia");
    if (!orden) return;
    const { rol, copia, faena } = orden.dataset;
    const pasos = JSON.parse(orden.dataset.pasos);
    const abrir = document.querySelector(".abrir-guia");
    const casillas = [...orden.querySelectorAll(".orden-casillas li")];
    const titulo = orden.querySelector("h2");
    const haz = orden.querySelector(".orden-haz");
    const porque = orden.querySelector(".orden-porque");
    const boton = (nombre) => orden.querySelector(`[data-guia="${nombre}"]`);
    const principal = boton("principal");
    const ir = boton("ir");
    const saltar = boton("saltar");
    const cerrar = boton("cerrar");
    const CLAVE = "bodeganet.guia";
    const normal = (ruta) => ruta.toLowerCase().replace(/\/(index)?$/, "") || "/";
    const aqui = normal(location.pathname);
    let marcado = null;

    const leer = () => {
        try {
            const todo = JSON.parse(localStorage.getItem(CLAVE));
            return todo?.copia === copia ? todo : { copia, roles: {} };
        } catch {
            return { copia, roles: {} };
        }
    };
    const avance = Object.assign({ estado: "oferta", paso: 0 }, leer().roles[rol]);
    if (!(avance.paso >= 0 && avance.paso < pasos.length)) avance.paso = 0;

    function guardar(cambio) {
        Object.assign(avance, cambio);
        const todo = leer();
        todo.roles[rol] = avance;
        try {
            localStorage.setItem(CLAVE, JSON.stringify(todo));
        } catch {
            // Sin almacenamiento la guía sigue funcionando en esta página.
        }
    }

    const visible = (e) => e.getClientRects().length > 0;

    // El primer campo sin completar o, si están todos, el botón que guarda.
    function objetivo(paso) {
        const lugar = paso.lugares.find((l) => normal(l.ruta) === aqui);
        for (const selector of lugar?.objetivos ?? []) {
            const control = [...document.querySelectorAll(selector)].find(visible);
            if (!control) continue;
            const esDato = control.matches("input, select") && !control.matches("form[method=get] *");
            if (!esDato || control.value === "") return control;
        }
        return null;
    }

    function marcar(paso) {
        const control = paso && objetivo(paso);
        const zona = control && (control.closest(".campo") ?? control);
        if (zona !== marcado?.zona) {
            marcado?.zona.classList.remove("guia-marca");
            zona?.classList.add("guia-marca");
        }
        marcado = zona ? { zona, control } : null;
        return marcado;
    }

    const cumple = (paso) => {
        if (paso.hecho) return document.getElementById("contenido").dataset.hecho === paso.hecho;
        if (!paso.llega || normal(paso.llega) !== aqui) return false;
        return !paso.con || [...new URLSearchParams(location.search)].some(([k, v]) => k.toLowerCase() === paso.con.toLowerCase() && v !== "");
    };

    function escribir(encabezado, instruccion, razon) {
        titulo.textContent = encabezado;
        haz.textContent = instruccion;
        porque.textContent = razon;
        porque.hidden = !razon;
    }

    function mostrar() {
        const { estado } = avance;
        const abierta = estado !== "cerrada";
        orden.hidden = !abierta;
        document.documentElement.classList.toggle("con-orden", abierta);
        abrir.hidden = false;
        abrir.setAttribute("aria-expanded", String(abierta));
        abrir.textContent = avance.empezada && !avance.terminada ? `Guía, paso ${avance.paso + 1} de ${pasos.length}` : "Guía";
        const hechas = estado === "final" ? pasos.length : avance.empezada ? avance.paso : 0;
        casillas.forEach((c, i) => {
            c.className = i < hechas ? "hecha" : i === hechas && estado === "activa" ? "actual" : "";
        });
        ir.hidden = saltar.hidden = true;
        principal.hidden = false;
        cerrar.textContent = "Cerrar";

        if (estado !== "activa") {
            marcar(null);
            if (estado === "final") {
                escribir("Faena terminada", `${faena}: listo. Los cambios quedaron en tu copia.`, "Para ver otra parte de la bodega, cambia de credencial en «Ver como»: cada rol tiene su propia faena.");
                principal.textContent = "Repetir";
            } else {
                escribir(faena, `Es una faena real en ${pasos.length} pasos. Te muestro dónde hacer cada cosa.`, "");
                principal.textContent = "Empezar";
                cerrar.textContent = "Ahora no";
            }
            return;
        }

        const paso = pasos[avance.paso];
        const enLugar = paso.lugares.some((l) => normal(l.ruta) === aqui);
        escribir(`Paso ${avance.paso + 1} de ${pasos.length}. ${paso.titulo}`, paso.haz, paso.porque);
        const destino = marcar(paso);
        const manual = !paso.hecho && !paso.llega && !paso.clic;
        saltar.hidden = false;
        ir.hidden = enLugar;
        ir.href = paso.ir;
        ir.textContent = paso.irTexto;
        principal.hidden = !enLugar || (!manual && !destino);
        principal.textContent = manual ? "Ya lo revisé" : "Muéstrame dónde";
        principal.dataset.accion = manual ? "avanzar" : "senalar";
    }

    function avanzar() {
        const ultimo = avance.paso === pasos.length - 1;
        guardar(ultimo ? { estado: "final", terminada: true } : { paso: avance.paso + 1 });
        mostrar();
    }

    principal.addEventListener("click", () => {
        if (avance.estado !== "activa") {
            guardar({ estado: "activa", paso: 0, empezada: true, terminada: false });
            // Quien ya está donde ocurre el primer paso no tiene que volver a llegar.
            if (cumple(pasos[0]) && pasos[0].llega) guardar({ paso: 1 });
            mostrar();
            titulo.focus();
        } else if (principal.dataset.accion === "avanzar") {
            avanzar();
            titulo.focus();
        } else if (marcado) {
            const quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;
            marcado.zona.scrollIntoView({ block: "center", behavior: quieto ? "auto" : "smooth" });
            marcado.control.focus({ preventScroll: true });
        }
    });
    saltar.addEventListener("click", () => {
        avanzar();
        titulo.focus();
    });
    cerrar.addEventListener("click", () => {
        guardar({ estado: "cerrada" });
        marcar(null);
        mostrar();
        abrir.focus();
    });
    abrir.addEventListener("click", () => {
        if (avance.estado === "cerrada") {
            guardar({ estado: avance.terminada ? "final" : avance.empezada ? "activa" : "oferta" });
            mostrar();
            titulo.focus();
        } else {
            cerrar.click();
        }
    });
    document.addEventListener("click", (e) => {
        const paso = pasos[avance.paso];
        if (avance.estado === "activa" && paso.clic && e.target.closest(paso.clic)) avanzar();
    });
    for (const evento of ["input", "change"]) {
        document.addEventListener(evento, (e) => {
            if (avance.estado === "activa" && e.target.closest("main")) marcar(pasos[avance.paso]);
        });
    }

    if (avance.estado === "activa") {
        while (avance.estado === "activa" && cumple(pasos[avance.paso])) {
            const { hecho } = pasos[avance.paso];
            avanzar();
            // Una acción guardada completa un solo paso.
            if (hecho) break;
        }
    }
    mostrar();
    // Si la página abrió con el foco en un error, que la orden no lo tape.
    const enFoco = document.activeElement;
    if (enFoco.closest("main")) enFoco.scrollIntoView({ block: "center" });
})();
