import { ReactNode, useSyncExternalStore } from "react";
import { Guia, leerGuia, NUEVA, Paso } from "./pasos";

const CLAVE = "interrogatorio_guia";
const oyentes = new Set<() => void>();
let actual: Guia = leer();

function leer() {
  try {
    return leerGuia(localStorage.getItem(CLAVE));
  } catch {
    return NUEVA;
  }
}
function guardar(g: Guia) {
  actual = g;
  try {
    localStorage.setItem(CLAVE, JSON.stringify(g));
  } catch {
    /* sin almacenamiento, la guía dura lo que dura la página */
  }
  oyentes.forEach((f) => f());
}
export const verGuia = () => actual;
export const guiaJugador = (cambio: Partial<Guia["jugador"]>) =>
  guardar({ ...actual, jugador: { ...actual.jugador, ...cambio } });
export const guiaObservador = (cambio: Partial<Guia["observador"]>) =>
  guardar({ ...actual, observador: { ...actual.observador, ...cambio } });
/** Al salir, el caso de práctica deja de estar al alcance de quien entre después. */
export const olvidarJugador = () => guardar({ ...actual, jugador: {} });

export const useGuia = () =>
  useSyncExternalStore(
    (f) => {
      oyentes.add(f);
      return () => oyentes.delete(f);
    },
    () => actual,
  );

/** Lleva la vista y el foco al primer control del paso que esté visible. */
export function mostrarDonde(foco: string) {
  for (const selector of foco.split(", ")) {
    const visible = [...document.querySelectorAll<HTMLElement>(selector)].find(
      (e) => e.offsetParent && !(e as HTMLButtonElement).disabled,
    );
    if (!visible) continue;
    if (visible.tabIndex < 0) visible.tabIndex = -1;
    const quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;
    visible.scrollIntoView({ block: "center", behavior: quieto ? "auto" : "smooth" });
    visible.focus({ preventScroll: true });
    return;
  }
}

/** Papel de recado de la conserjería. Va dentro de la página, nunca encima. */
export function Papel(props: { titulo: string; numero?: string; children: ReactNode }) {
  return (
    <section className="recado" aria-label="Guía">
      <p className="recado-membrete">
        <span>Recado de conserjería</span>
        {props.numero && <span>{props.numero}</span>}
      </p>
      <h2>{props.titulo}</h2>
      {props.children}
    </section>
  );
}

export function Recado(props: {
  pasos: Paso[];
  indice: number;
  cerrar: () => void;
  listo?: () => void;
}) {
  const paso = props.pasos[props.indice];
  return (
    <Papel titulo={paso.titulo} numero={`${props.indice + 1} de ${props.pasos.length}`}>
      <p>{paso.hacer}</p>
      <p className="recado-motivo">{paso.porque}</p>
      <div className="recado-botones">
        <button onClick={() => mostrarDonde(paso.foco)}>Mostrar dónde</button>
        {paso.manual && <button onClick={props.listo}>{paso.manual}</button>}
        <button className="recado-cerrar" onClick={props.cerrar}>
          Cerrar guía
        </button>
      </div>
    </Papel>
  );
}
