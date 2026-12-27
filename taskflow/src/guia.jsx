import { useEffect, useRef, useState } from "react";
import { Palitos } from "./ui.jsx";
import "./guia.css";

const guardado = "taskflow-guia";
const navSemana = 'nav a[href="#/"]';
const navAdmin = 'nav a[href="#/administracion"]';

// Cada paso avanza con `evento`, que las pantallas anotan cuando la persona
// hace la acción. `blancos` son los controles que puede señalar, en orden.
export const GUIAS = {
  USER: {
    inicio: "#/",
    oferta: "Una entrega se atrasó. ¿La resolvemos?",
    resumen:
      "Seis pasos cortos en tu propia pizarra: encontrarla, darle responsable, moverla, topar con el límite y terminar una.",
    final: "Eso es una semana bien llevada",
    cierre:
      "La que rescataste ya no está pegada en hoy y en su tablero quedó un espacio libre. Ahora mira la misma pizarra desde la administración.",
    pasos: [
      {
        titulo: "Encuentra lo atrasado",
        hacer:
          "Abre un papel de los que quedaron pegados en el borde de hoy. Si uno no tiene responsable, parte por ese.",
        porque:
          "Lo atrasado se queda ahí hasta que alguien lo resuelve. Así nadie tiene que ir a buscarlo.",
        evento: "abre-atrasada",
        blancos: () => ["[data-guia=sin-dueno]", ".atrasada", navSemana],
      },
      {
        titulo: "Dale un responsable",
        hacer: "Elige a alguien en «Responsable» y guarda los cambios.",
        porque: "Una tarea atrasada que es de todos no es de nadie.",
        evento: "asigna",
        blancos: ({ tarjeta }) => [
          "dialog [name=assigneeId]",
          `[data-tarjeta="${tarjeta}"] .task-title`,
          ".atrasada",
          navSemana,
        ],
      },
      {
        titulo: "Muévela a En progreso",
        hacer:
          "Usa la flecha de la tarjeta o arrástrala desde los puntos de su esquina.",
        porque: "El equipo ve de inmediato que alguien ya empezó con ella.",
        evento: "empieza",
        blancos: ({ tarjeta }) => [
          `.col-0 [data-tarjeta="${tarjeta}"] .advance`,
          ".col-0 .advance",
          ".nav-tableros a",
        ],
      },
      {
        titulo: "Topa con el límite",
        hacer:
          "En progreso quedó sin espacios. Intenta pasar otra tarjeta igual.",
        porque:
          "El límite evita empezar cinco cosas y no terminar ninguna: primero se cierra una.",
        evento: "limite",
        blancos: () => [".col-0 .advance", ".nav-tableros a"],
      },
      {
        titulo: "Termina la que rescataste",
        hacer: "Pasa a Hecho la tarjeta atrasada que moviste recién.",
        porque: "Se libera un espacio y la siguiente ya puede entrar.",
        evento: "termina",
        blancos: ({ tarjeta }) => [
          `.col-1 [data-tarjeta="${tarjeta}"] .advance`,
          ".col-1 .advance",
          ".nav-tableros a",
        ],
      },
      {
        titulo: "Vuelve a la semana",
        hacer: "Abre «La semana» y revisa qué sigue pegado en el borde de hoy.",
        porque:
          "Lo que se termina sale de la pizarra; lo que falta sigue a la vista.",
        evento: "semana",
        blancos: () => [navSemana],
      },
    ],
  },
  ADMIN: {
    inicio: "#/administracion",
    oferta: "Alguien deja el equipo. ¿Ordenamos sus accesos?",
    resumen:
      "Cinco pasos cortos: revisar las cuentas, bloquear un acceso, traspasar un tablero y ver que todo quedó anotado.",
    final: "Accesos en orden",
    cierre:
      "La cuenta quedó bloqueada, el tablero cambió de manos y ambos cambios tienen fecha y autor. Puedes desbloquearla cuando quieras.",
    pasos: [
      {
        titulo: "Revisa las cuentas",
        hacer: "Mira quién tiene acceso y abre la ficha de una persona.",
        porque:
          "Antes de cambiar algo conviene ver qué tableros tiene y cuándo entró por última vez.",
        evento: "abre-cuenta",
        blancos: () => [
          "[data-guia=cuenta-con-tablero]",
          "[data-guia=cuenta]",
          "[data-guia=seccion-users]",
          navAdmin,
        ],
      },
      {
        titulo: "Bloquea su acceso",
        hacer: "En su ficha, presiona «Bloquear cuenta».",
        porque:
          "Deja de entrar de inmediato, y sus tarjetas y comentarios no se pierden.",
        evento: "bloquea",
        blancos: () => [
          "dialog [data-guia=bloquear]",
          "[data-guia=cuenta-con-tablero]",
          "[data-guia=cuenta]",
          "[data-guia=seccion-users]",
          navAdmin,
        ],
      },
      {
        titulo: "Busca un tablero",
        hacer: "Pasa a «Tableros» y abre uno.",
        porque:
          "Un tablero cuyo dueño ya no está necesita que otra persona responda por él.",
        evento: "abre-tablero",
        blancos: () => [
          "[data-guia=tablero-ajeno]",
          "[data-guia=tablero]",
          "[data-guia=seccion-boards]",
          navAdmin,
        ],
      },
      {
        titulo: "Traspásalo",
        hacer: "Elige a quién lo recibe y presiona «Traspasar tablero».",
        porque:
          "La nueva persona podrá invitar, poner límites y editar. Quien lo tenía queda como editor.",
        evento: "traspasa",
        blancos: () => [
          "dialog [data-guia=quien]",
          "dialog [data-guia=traspasar]",
          "[data-guia=tablero-ajeno]",
          "[data-guia=tablero]",
          "[data-guia=seccion-boards]",
          navAdmin,
        ],
      },
      {
        titulo: "Mira el registro",
        hacer: "Abre «Registro» y busca tus dos cambios.",
        porque:
          "Si mañana alguien pregunta quién bloqueó esa cuenta, la respuesta está aquí.",
        evento: "registro",
        blancos: () => ["[data-guia=seccion-events]", navAdmin],
      },
    ],
  },
};

const nuevo = { paso: 0, estado: "oferta", datos: {} };

function leer() {
  try {
    return JSON.parse(localStorage.getItem(guardado)) || {};
  } catch {
    return {};
  }
}
function guardar(todo) {
  try {
    localStorage.setItem(guardado, JSON.stringify(todo));
  } catch {
    // Sin almacenamiento la guía funciona igual, pero no se retoma al volver.
  }
}

// El avance se guarda por copia de demostración y rol: una copia nueva parte
// con las tarjetas en su lugar y, por lo tanto, con la guía desde el comienzo.
export function useGuia(user) {
  const rol = user?.admin ? "ADMIN" : "USER";
  const activa = Boolean(user?.demo && !user.readOnly);
  const clave = `${user?.id}:${rol}`;
  const [todo, setTodo] = useState(leer);
  const { paso, estado, datos } = todo[clave] ?? nuevo;
  const guia = GUIAS[rol];

  const cambiar = (siguiente) =>
    setTodo((antes) => {
      const actual = antes[clave] ?? nuevo;
      const cambio = siguiente(actual);
      if (cambio === actual) return antes;
      // Solo se recuerdan las copias más recientes.
      const otras = { ...antes };
      delete otras[clave];
      const despues = Object.fromEntries([
        ...Object.entries(otras).slice(-5),
        [clave, cambio],
      ]);
      guardar(despues);
      return despues;
    });
  const avanzar = (actual, extra = {}) => ({
    paso: actual.paso + 1 < guia.pasos.length ? actual.paso + 1 : 0,
    estado: actual.paso + 1 < guia.pasos.length ? "abierta" : "fin",
    datos: { ...actual.datos, ...extra },
  });

  return {
    activa,
    rol,
    guia,
    estado,
    indice: paso,
    paso: guia.pasos[paso],
    datos,
    anotar: (evento, extra) => {
      if (activa)
        cambiar((actual) =>
          actual.estado === "abierta" &&
          guia.pasos[actual.paso].evento === evento
            ? avanzar(actual, extra)
            : actual,
        );
    },
    hecho: () => cambiar((actual) => avanzar(actual)),
    empezar: () => {
      cambiar(() => ({ ...nuevo, estado: "abierta" }));
      if (window.location.hash !== guia.inicio)
        window.location.hash = guia.inicio;
    },
    seguir: () => cambiar((actual) => ({ ...actual, estado: "abierta" })),
    dejar: () =>
      cambiar((actual) => ({
        ...actual,
        estado: actual.estado === "abierta" ? "pausa" : "cerrada",
      })),
  };
}

// Marca con el plumón de foco el control del paso, aunque la pantalla cambie.
function useBlanco(guia) {
  const [hay, setHay] = useState(true);
  const seguir = guia.activa && guia.estado === "abierta";
  const selectores = seguir ? guia.paso.blancos(guia.datos).join("|") : "";
  useEffect(() => {
    if (!selectores) return;
    let marcado = null;
    let cuadro = 0;
    const ubicar = () => {
      cuadro = 0;
      const abierto = document.querySelector("dialog[open]");
      let encontrado = null;
      for (const selector of selectores.split("|")) {
        const candidatos = [...document.querySelectorAll(selector)].filter(
          (item) => !abierto || abierto.contains(item),
        );
        encontrado = candidatos.find((item) => !item.disabled) ?? null;
        // Un control que está guardando se espera; no se salta a otro.
        if (candidatos.length) break;
      }
      if (encontrado !== marcado) {
        marcado?.removeAttribute("data-guia-foco");
        encontrado?.setAttribute("data-guia-foco", "");
        marcado = encontrado;
      }
      setHay(Boolean(encontrado));
    };
    ubicar();
    const observador = new MutationObserver(() => {
      if (!cuadro) cuadro = requestAnimationFrame(ubicar);
    });
    observador.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["disabled", "open", "data-guia"],
    });
    return () => {
      observador.disconnect();
      cancelAnimationFrame(cuadro);
      marcado?.removeAttribute("data-guia-foco");
    };
  }, [selectores]);
  return hay;
}

function mostrarDonde() {
  const blanco = document.querySelector("[data-guia-foco]");
  blanco?.scrollIntoView?.({ block: "center", inline: "center" });
  blanco?.focus({ preventScroll: true });
}

function Paso({ guia, hay, enDialogo }) {
  const { paso, indice } = guia;
  const total = guia.guia.pasos.length;
  return (
    <>
      <p className="guia-cuenta">
        <Palitos hechos={indice + 1} total={total} />
        Paso {indice + 1} de {total}
      </p>
      <div className="guia-texto" aria-live="polite" aria-atomic="true">
        <h2>{paso.titulo}</h2>
        <p>{paso.hacer}</p>
        <p className="guia-porque">{paso.porque}</p>
        {enDialogo && !hay && (
          <p className="guia-porque">Para este paso, cierra este papel.</p>
        )}
      </div>
      <div className="guia-botones">
        {hay && (
          <button
            type="button"
            className="button primary"
            onClick={mostrarDonde}
          >
            Muéstrame dónde
          </button>
        )}
        <button type="button" className="link" onClick={guia.hecho}>
          Ya lo hice
        </button>
      </div>
      <button type="button" className="link guia-despues" onClick={guia.dejar}>
        Seguir después
      </button>
    </>
  );
}

// La bandeja de los plumones, al pie de la pizarra: ahí vive la guía.
export function Bandeja({ guia, cambiarRol, ocupado, elDialogo }) {
  const caja = useRef(null);
  const hay = useBlanco(guia);
  const visible =
    guia.activa && ["oferta", "abierta", "fin"].includes(guia.estado);
  useEffect(() => {
    elDialogo(
      guia.activa && guia.estado === "abierta" ? (
        <section className="guia-dialogo" aria-label="Guía">
          <Paso guia={guia} hay={hay} enDialogo />
        </section>
      ) : null,
    );
  }, [guia.activa, guia.estado, guia.indice, guia.rol, hay]);
  useEffect(() => {
    const raiz = document.documentElement.style;
    if (!visible || typeof ResizeObserver === "undefined") return;
    // Los avisos suben lo que mide la bandeja.
    const medir = new ResizeObserver(() =>
      raiz.setProperty("--bandeja", `${caja.current?.offsetHeight ?? 0}px`),
    );
    medir.observe(caja.current);
    return () => {
      medir.disconnect();
      raiz.removeProperty("--bandeja");
    };
  }, [visible]);
  if (!visible) return null;
  const { oferta, resumen, final, cierre } = guia.guia;
  return (
    <aside
      className={`bandeja bandeja-${guia.estado}`}
      aria-label="Guía"
      ref={caja}
    >
      {guia.estado === "abierta" && <Paso guia={guia} hay={hay} />}
      {guia.estado === "oferta" && (
        <>
          <div className="guia-texto">
            <h2>{oferta}</h2>
            <p>{resumen}</p>
          </div>
          <div className="guia-botones">
            <button
              type="button"
              className="button primary"
              onClick={guia.empezar}
            >
              Empezar la guía
            </button>
            <button type="button" className="link" onClick={guia.dejar}>
              Ahora no
            </button>
          </div>
        </>
      )}
      {guia.estado === "fin" && (
        <>
          <div className="guia-texto" role="status">
            <h2>{final}</h2>
            <p>{cierre}</p>
          </div>
          <div className="guia-botones">
            {cambiarRol && (
              <button
                type="button"
                className="button primary"
                disabled={ocupado}
                onClick={() => {
                  guia.dejar();
                  cambiarRol(guia.rol === "ADMIN" ? "USER" : "ADMIN");
                }}
              >
                Seguir como{" "}
                {guia.rol === "ADMIN" ? "integrante" : "administrador"}
              </button>
            )}
            <button type="button" className="link" onClick={guia.dejar}>
              Cerrar la guía
            </button>
          </div>
        </>
      )}
    </aside>
  );
}

// Siempre en el mismo lugar, arriba: abre, retoma o repite la guía.
export function BotonGuia({ guia }) {
  const abierta = guia.estado === "abierta";
  const detalle = {
    abierta: "cerrar",
    pausa: `seguir en el paso ${guia.indice + 1}`,
    cerrada: "empezar",
    oferta: "empezar",
    fin: "repetir",
  }[guia.estado];
  return (
    <button
      type="button"
      className="boton-guia"
      aria-expanded={abierta}
      onClick={
        abierta
          ? guia.dejar
          : guia.estado === "pausa"
            ? guia.seguir
            : guia.empezar
      }
    >
      Guía<span>: {detalle}</span>
    </button>
  );
}
