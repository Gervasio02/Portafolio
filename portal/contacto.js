"use strict";

// Formulario de contacto de la portada. Valida en el navegador con mensajes
// específicos, envía a labs (Azure) y, si el servidor no responde, ofrece el
// mismo mensaje listo para mandar por correo.

(() => {
  const form = document.getElementById("contacto-form");
  const estado = document.getElementById("contacto-estado");
  const registro = window.APPS_PORTAFOLIO;
  if (!form || !registro) return;
  const boton = form.querySelector('button[type="submit"]');
  const CORREO = /^[^@\s]{1,64}@[^@\s]{1,190}\.[a-z]{2,24}$/i;
  const reglas = {
    nombre: (v) => (v.trim().length >= 2 ? "" : "Escribe tu nombre o el de tu empresa."),
    correo: (v) => (CORREO.test(v.trim()) ? "" : "Revisa el correo: lo necesito para responderte."),
    tipo: (v) => (v ? "" : "Elige de qué se trata."),
    mensaje: (v) => (v.trim().length >= 20 ? "" : "Cuéntame un poco más (al menos 20 caracteres)."),
  };
  const avisar = (texto, tipo) => {
    estado.textContent = texto;
    estado.dataset.tipo = tipo;
  };
  const marcar = (errores) => {
    for (const nombre of Object.keys(reglas)) {
      const campo = form.elements[nombre];
      campo.setAttribute("aria-invalid", String(Boolean(errores[nombre])));
    }
  };

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const datos = Object.fromEntries(new FormData(form));
    const errores = {};
    for (const [nombre, regla] of Object.entries(reglas)) {
      const error = regla(datos[nombre] || "");
      if (error) errores[nombre] = error;
    }
    marcar(errores);
    if (Object.keys(errores).length) {
      avisar(Object.values(errores).join(" "), "error");
      form.querySelector('[aria-invalid="true"]').focus();
      return;
    }
    boton.disabled = true;
    avisar("Enviando…", "info");
    const lento = setTimeout(() => avisar("Enviando… el servidor estaba dormido y está despertando, tarda unos segundos.", "info"), 3000);
    try {
      const r = await fetch(`${registro.api}/api/contacto`, {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify(datos),
        signal: AbortSignal.timeout ? AbortSignal.timeout(45000) : undefined,
      });
      if (r.status === 201 || r.status === 204) {
        form.reset();
        marcar({});
        avisar("¡Listo! Recibí tu mensaje y te respondo a tu correo.", "ok");
      } else if (r.status === 422) {
        const cuerpo = await r.json();
        marcar(cuerpo.errores || {});
        avisar(Object.values(cuerpo.errores || {}).join(" ") || "Revisa los datos.", "error");
      } else {
        const cuerpo = await r.json().catch(() => ({}));
        throw new Error(cuerpo.detail || "No se pudo enviar.");
      }
    } catch (error) {
      const asunto = encodeURIComponent("Contacto desde gervasio.sbs");
      const cuerpo = encodeURIComponent(`${datos.mensaje}\n\n${datos.nombre} · ${datos.correo}`);
      estado.replaceChildren(
        `${error.message && error.message !== "Failed to fetch" ? error.message + " " : "No pude conectar con el servidor. "}`,
      );
      const enlace = document.createElement("a");
      enlace.href = `mailto:Gervasiot19@gmail.com?subject=${asunto}&body=${cuerpo}`;
      enlace.textContent = "Envíalo por correo con un clic";
      estado.append(enlace, ".");
      estado.dataset.tipo = "error";
    } finally {
      clearTimeout(lento);
      boton.disabled = false;
    }
  });
})();
