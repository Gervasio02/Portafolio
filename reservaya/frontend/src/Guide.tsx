import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import type { Role } from "./api";
import {
  GuiaContext,
  PASOS,
  siguiente,
  useGuia,
  type Avance,
  type Hecho,
} from "./guia";
import { useDemo, useSession } from "./session";

const CLAVE = "reservaya-guia";
type Guardado = Partial<Record<Role, Avance>>;

function leer(): Guardado {
  try {
    const data = JSON.parse(localStorage.getItem(CLAVE) ?? "{}");
    const limpio: Guardado = {};
    for (const role of ["client", "admin"] as const) {
      const avance = data?.[role];
      if (
        ["activa", "guardada", "terminada"].includes(avance?.estado) &&
        Number.isInteger(avance.paso) &&
        avance.paso >= 0 &&
        avance.paso <= PASOS[role].length
      )
        limpio[role] = avance;
    }
    return limpio;
  } catch {
    return {};
  }
}
function guardar(data: Guardado) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(data));
  } catch {
    // Sin almacenamiento la guía funciona igual; solo no recuerda el avance.
  }
}

/** Solo con el recinto de prueba abierto: sus pasos reservan, cierran y cancelan. */
function useRolDeGuia(): Role | null {
  const { data } = useSession();
  return data?.demo_expires_at && data.account ? data.account.role : null;
}

export function GuideProvider({ children }: { children: ReactNode }) {
  const role = useRolDeGuia();
  const [todo, setTodo] = useState(leer);
  const avance = role ? todo[role] : undefined;
  const cambiar = useCallback(
    (next: (actual: Avance | undefined) => Avance | undefined) => {
      if (!role) return;
      setTodo((actual) => {
        const nuevo = next(actual[role]);
        if (nuevo === actual[role]) return actual;
        const data = { ...actual, [role]: nuevo };
        guardar(data);
        return data;
      });
    },
    [role],
  );
  const avisar = useCallback(
    (hecho: Hecho) =>
      cambiar((actual) =>
        role && actual ? siguiente(PASOS[role], actual, hecho) : actual,
      ),
    [cambiar, role],
  );
  const value = useMemo(() => {
    const espera =
      role && avance?.estado === "activa"
        ? PASOS[role][avance.paso]?.hecho
        : undefined;
    return {
      avisar,
      avance,
      marca: (hecho: Hecho, aplica = true) =>
        aplica && hecho === espera ? { "data-guia": hecho } : {},
      abrir: () =>
        cambiar((actual) =>
          actual?.estado === "terminada" || !actual
            ? { estado: "activa", paso: 0 }
            : { ...actual, estado: "activa" },
        ),
      cambiar,
    };
  }, [avance, avisar, cambiar, role]);
  return <GuiaContext.Provider value={value}>{children}</GuiaContext.Provider>;
}

/** Lleva la vista y el foco al control marcado, aunque esté en otra pantalla. */
function senalar(irA: () => void) {
  const mostrar = () => {
    const control = document.querySelector<HTMLElement>("[data-guia]");
    if (!control) return false;
    const quieto = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    control.scrollIntoView?.({
      block: "center",
      behavior: quieto ? "auto" : "smooth",
    });
    control.focus({ preventScroll: true });
    return true;
  };
  if (mostrar()) return;
  irA();
  let intentos = 0;
  const reloj = setInterval(() => {
    if (mostrar() || ++intentos > 30) clearInterval(reloj);
  }, 100);
}

/** La jugada dibujada: el balón va por el paso actual. */
function Jugada({ total, paso }: { total: number; paso: number }) {
  const puntos = Array.from({ length: total }, (_, i) => ({
    x: 22 + (i * 216) / (total - 1),
    y: i % 2 ? 34 : 82,
  }));
  return (
    <svg className="jugada" viewBox="0 0 260 116" aria-hidden="true">
      <path
        className="trazo"
        d="M2 2H258V114H2Z M130 2V114 M154 58a24 24 0 1 1-48 0a24 24 0 1 1 48 0 M2 34H26V82H2 M258 34H234V82H258"
      />
      <path
        className="pase"
        d={`M${puntos.map(({ x, y }) => `${x} ${y}`).join("L")}`}
      />
      {puntos.map(({ x, y }, i) => (
        <g key={x} className={i < paso ? "hecho" : i === paso ? "va" : ""}>
          <circle cx={x} cy={y} r="13" />
          <text x={x} y={y + 5.5}>
            {i + 1}
          </text>
        </g>
      ))}
    </svg>
  );
}

export function Guide() {
  const role = useRolDeGuia();
  const guia = useGuia() as ReturnType<typeof useGuia> & {
    cambiar: (next: (actual: Avance | undefined) => Avance) => void;
  };
  const navigate = useNavigate();
  const demo = useDemo();
  // Lo recién terminado se despide una vez; al volver otro día ya no aparece.
  const [cerrada, setCerrada] = useState<Role | null>(null);
  const [vioFinal, setVioFinal] = useState<Role | null>(null);
  const { avance } = guia;
  if (role && avance?.estado === "activa" && vioFinal !== role)
    setVioFinal(role);
  if (role && avance?.estado === "activa" && cerrada === role) setCerrada(null);
  if (!role) return null;
  const pasos = PASOS[role];
  const otro = role === "admin" ? "jugador" : "dueño";

  let contenido: ReactNode;
  if (!avance)
    contenido = (
      <>
        <div className="pizarra-texto">
          <h2>¿Te mostramos la jugada?</h2>
          <p>
            {role === "admin"
              ? "Un turno en recepción: ves quién llega, cierras una cancha y cambias un precio."
              : "Una reserva completa: eliges hora, ves tu comprobante y cancelas."}{" "}
            Son {pasos.length} pasos y avanzan solos cuando los haces.
          </p>
        </div>
        <div className="pizarra-botones">
          <button type="button" className="button" onClick={guia.abrir}>
            Empezar la guía
          </button>
          <button
            type="button"
            className="link"
            onClick={() =>
              guia.cambiar(() => ({ estado: "guardada", paso: 0 }))
            }
          >
            Ahora no
          </button>
        </div>
      </>
    );
  else if (avance.estado === "activa") {
    const paso = pasos[avance.paso];
    contenido = (
      <>
        <div className="pizarra-texto" aria-live="polite">
          <p className="pizarra-cuenta">
            Paso {avance.paso + 1} de {pasos.length}
          </p>
          <h2>{paso.titulo}</h2>
          <p>{paso.que}</p>
          <p className="porque">{paso.porque}</p>
        </div>
        <div className="pizarra-botones">
          <button
            type="button"
            className="button"
            onClick={() => senalar(() => void navigate(paso.ruta))}
          >
            Muéstrame dónde
          </button>
          <button
            type="button"
            className="link"
            onClick={() => guia.avisar(paso.hecho)}
          >
            Ya lo hice
          </button>
          <button
            type="button"
            className="link"
            onClick={() =>
              guia.cambiar(() => ({ estado: "guardada", paso: avance.paso }))
            }
          >
            Pausar
          </button>
        </div>
      </>
    );
  } else if (
    avance.estado === "terminada" &&
    vioFinal === role &&
    cerrada !== role
  )
    contenido = (
      <>
        <div className="pizarra-texto" aria-live="polite">
          <h2>Jugada completa</h2>
          <p>
            {role === "admin"
              ? "Ahora mira el recinto como jugador: el precio que cambiaste ya aparece en su tablero."
              : "Ahora pasa detrás del mesón: tu reserva cancelada quedó anotada en el recinto."}
          </p>
        </div>
        <div className="pizarra-botones">
          <button
            type="button"
            className="button"
            disabled={demo.isPending}
            onClick={() => demo.mutate(role === "admin" ? "client" : "admin")}
          >
            Seguir como {otro}
          </button>
          <button
            type="button"
            className="link"
            onClick={() => setCerrada(role)}
          >
            Cerrar la guía
          </button>
        </div>
      </>
    );
  else return null;

  return (
    <aside className="pizarra no-print" aria-label="Guía paso a paso">
      <Jugada
        total={pasos.length}
        paso={
          avance?.estado === "terminada" ? pasos.length : (avance?.paso ?? 0)
        }
      />
      {contenido}
    </aside>
  );
}

/** El lugar fijo para empezar, retomar o repetir. */
export function GuideButton() {
  const { avance, abrir } = useGuia();
  if (!avance || avance.estado === "activa") return null;
  return (
    <button type="button" onClick={abrir}>
      {avance.estado === "terminada"
        ? "Repetir la guía"
        : avance.paso
          ? "Retomar la guía"
          : "Guía"}
    </button>
  );
}
