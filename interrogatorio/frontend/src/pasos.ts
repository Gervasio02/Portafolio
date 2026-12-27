/**
 * Pasos de la guía. Solo miran lo que la persona ya hizo o ve en pantalla:
 * nunca comparan respuestas con las pruebas ni sugieren a quién acusar.
 */
import type { Game } from "./api";

export type Lugar = "sala" | "libreta" | "turno";
export type Paso = {
  id: string;
  lugar: Lugar;
  titulo: string;
  hacer: string;
  porque: string;
  /** Control al que lleva el botón «Mostrar dónde». */
  foco: string;
  /** Texto del botón cuando la acción no siempre se puede detectar. */
  manual?: string;
};

export const JUGADOR: Paso[] = [
  {
    id: "mirar",
    lugar: "sala",
    titulo: "Toma una prueba",
    hacer: "En «Pruebas sobre la mesa», toca cualquiera de las tres y lee qué dice.",
    porque:
      "Mirar es gratis. Cada prueba describe un detalle de quien entró, nunca un nombre.",
    foco: ".objetos button",
  },
  {
    id: "coartada",
    lugar: "sala",
    titulo: "Pregunta dónde estaba",
    hacer: "Con una persona al frente, toca «Dónde estaba». Gasta una ficha.",
    porque:
      "Es su versión de las 22:00. Queda anotada en la libreta para compararla después.",
    foco: '[data-tema="coartada"]',
  },
  {
    id: "testigo",
    lugar: "sala",
    titulo: "Pregunta qué vio",
    hacer: "Cambia de persona en el tablero de llaves y toca «Qué vio».",
    porque:
      "Sobre los demás nadie miente. Así se confirma, o se cae, la versión de otra persona.",
    foco: '[data-tema="testigo"]',
  },
  {
    id: "mostrar",
    lugar: "sala",
    titulo: "Muestra una prueba",
    hacer:
      "Toma una prueba y usa el botón «Mostrársela» para ponerla frente a la persona.",
    porque: "Con la prueba a la vista tendrá que decir la verdad sobre ese detalle.",
    foco: ".mostrar, .objetos button",
  },
  {
    id: "contrastar",
    lugar: "libreta",
    titulo: "Contrasta en la libreta",
    hacer:
      "Compara la fila de esa persona con «En la escena». Si algo no calza, toca «Descartar».",
    porque:
      "Descartar no gasta fichas y se puede deshacer. Si todo calza, sigue con otra prueba.",
    foco: ".cotejo tbody .enlace",
    manual: "Ya comparé",
  },
  {
    id: "completar",
    lugar: "sala",
    titulo: "Completa las tres pruebas",
    hacer: "Elige a alguien que siga en duda y muéstrale las pruebas que le falten.",
    porque:
      "Quien entró calza con las tres. Acusar sin haberlas cotejado descuenta 15 puntos por cada una.",
    foco: ".mostrar, .objetos button",
  },
  {
    id: "acusar",
    lugar: "libreta",
    titulo: "Firma la acusación",
    hacer: "Cuando una sola persona calce con las tres, toca «Acusar a alguien».",
    porque: "Solo hay una oportunidad: al firmar se cierra el caso y se sabe qué pasó.",
    foco: ".cierre .acusar",
  },
];

export const OBSERVADOR: Paso[] = [
  {
    id: "resumen",
    lugar: "turno",
    titulo: "Lee cómo va el turno",
    hacer: "En la tabla del resumen, busca qué dificultad tiene menos aciertos.",
    porque: "Si casi nadie resuelve una dificultad, sus casos podrían ser injustos.",
    foco: '.datos, [data-pestana="resumen"]',
    manual: "Ya la encontré",
  },
  {
    id: "partidas",
    lugar: "turno",
    titulo: "Abre el registro de partidas",
    hacer: "Toca la pestaña «Partidas».",
    porque: "Ahí queda cada caso que alguien abrió, con su dificultad y su resultado.",
    foco: '[data-pestana="partidas"]',
  },
  {
    id: "filtro",
    lugar: "turno",
    titulo: "Quédate con las cerradas",
    hacer: "En «Estado», elige «Cerradas».",
    porque:
      "Solo un caso cerrado muestra quién fue. Los abiertos guardan su solución, también para ti.",
    foco: '#filtro-estado, [data-pestana="partidas"]',
  },
  {
    id: "detalle",
    lugar: "turno",
    titulo: "Revisa una partida",
    hacer: "Toca el nombre de una partida y mira a quién se preguntó y en qué orden.",
    porque:
      "Muestra cómo llegó a su acusación. Las notas y los nombres de cuenta no se ven.",
    foco: '.datos tbody .enlace, [data-pestana="partidas"]',
    manual: "No hay partidas",
  },
  {
    id: "expedientes",
    lugar: "turno",
    titulo: "Termina en los expedientes",
    hacer: "Toca la pestaña «Expedientes».",
    porque:
      "Son las historias que usa el juego. Quien administra las escribe; tú solo las lees.",
    foco: '[data-pestana="expedientes"]',
  },
];

/** Lo que la guía recuerda y el servidor no guarda. */
export type Memoria = { miro?: boolean; comparo?: boolean };

type Partida = Pick<Game, "history" | "discarded" | "finished" | "case">;

export function hechosJugador(game: Partida, memoria: Memoria): string[] {
  const fisicas = game.case.clues.filter((c) => c.kind === "fisica").map((c) => c.id);
  const mostradas = (persona: number) =>
    new Set(
      game.history
        .filter((h) => h.suspect_id === persona && fisicas.includes(h.clue_id ?? -1))
        .map((h) => h.clue_id),
    ).size;
  const preguntado = (tema: string) =>
    game.history.some((h) => h.topic === tema && h.clue_id === null);
  const cuenta = game.case.suspects.map((s) => mostradas(s.id));
  const estado: Record<string, boolean> = {
    mirar: !!memoria.miro || cuenta.some((n) => n > 0),
    coartada: preguntado("coartada"),
    testigo: preguntado("testigo"),
    mostrar: cuenta.some((n) => n > 0),
    contrastar: !!memoria.comparo || game.discarded.length > 0,
    completar: cuenta.some((n) => n >= game.case.physical_total),
    acusar: game.finished,
  };
  return Object.keys(estado).filter((id) => estado[id]);
}

/** Primer paso pendiente; si no queda ninguno, el largo de la lista. */
export function pasoActual(pasos: Paso[], hechos: string[]): number {
  const i = pasos.findIndex((p) => !hechos.includes(p.id));
  return i === -1 ? pasos.length : i;
}

/** El panel avanza en orden: abrir una pestaña antes de tiempo no salta pasos. */
export function avanzar(pasos: Paso[], hechos: string[], id: string): string[] {
  return pasos[pasoActual(pasos, hechos)]?.id === id ? [...hechos, id] : hechos;
}

export type Estado = "activa" | "pausada" | "lista";
export type Guia = {
  jugador: { estado?: Estado; caso?: number } & Memoria;
  observador: { estado?: Estado; hechos: string[] };
};
export const NUEVA: Guia = { jugador: {}, observador: { hechos: [] } };

/** Lo guardado puede venir de otra versión o estar dañado. */
export function leerGuia(texto: string | null): Guia {
  try {
    const x = JSON.parse(texto || "null");
    return {
      jugador: { ...x?.jugador },
      observador: {
        ...x?.observador,
        hechos: Array.isArray(x?.observador?.hechos) ? x.observador.hechos : [],
      },
    };
  } catch {
    return NUEVA;
  }
}
