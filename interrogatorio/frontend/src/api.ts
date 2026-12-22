export type Level = "facil" | "medio" | "dificil";
export type Topic =
  "coartada" | "testigo" | "victima" | "tarjeta" | "mano" | "calzado";
export type Suspect = {
  id: number;
  name: string;
  role: string;
  personality: string;
  room: string;
};
export type Clue = {
  id: number;
  title: string;
  detail: string;
  kind: "fisica" | "testimonio";
  trait: Topic | null;
  value: string | null;
};
export type Fact = {
  suspect_id: number;
  topic: Topic;
  value: string;
  status: "declarado" | "cotejado" | "confirmado" | "desmentido";
};
export type Entry = {
  suspect_id: number;
  question: string;
  answer: string;
  clue_id: number | null;
  topic?: Topic | null;
  facts?: Fact[];
  new_clues?: number[];
};
export type Result = {
  correct: boolean;
  score: number;
  breakdown: {
    total: number;
    questions_cost: number;
    unchecked: number;
    unchecked_cost: number;
  } | null;
  culprit: string;
  accused: string | null;
  motive: string;
  timeline: string[];
  missed_clues: Clue[];
  secrets: { name: string; secret: string; lied: boolean }[];
  code: string | null;
};
export type Game = {
  id: number;
  case: {
    version: number;
    difficulty: Level;
    title: string;
    victim: string;
    scene: string;
    summary: string;
    timeline: string[];
    suspects: Suspect[];
    clues: Clue[];
    physical_total: number;
  };
  result: Result | null;
  questions: number;
  remaining: number;
  min_questions: number;
  finished: boolean;
  notes: string;
  discarded: number[];
  history: Entry[];
  ranked: boolean;
};
export type GameSummary = {
  id: number;
  title: string;
  difficulty: Level;
  questions: number;
  remaining: number;
  finished: boolean;
  score: number | null;
};

export const LEVELS: Record<Level, string> = {
  facil: "Fácil",
  medio: "Medio",
  dificil: "Difícil",
};

// En producción la API está en el mismo dominio (VITE_API_URL vacío).
const API = import.meta.env.VITE_API_URL ?? "http://localhost:8000";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function call(
  path: string,
  token = "",
  method = "GET",
  body?: unknown,
  keepalive = false,
): Promise<Response> {
  let r: Response;
  try {
    r = await fetch(API + path, {
      method,
      keepalive,
      headers: {
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(
      0,
      "No hay respuesta del servidor. Revisa tu conexión y vuelve a intentarlo.",
    );
  }
  if (!r.ok) {
    let detail = `El servidor no pudo completar la acción (error ${r.status}). Inténtalo otra vez.`;
    try {
      const data = await r.json();
      if (typeof data.detail === "string")
        detail = data.detail.replace(/\.?$/, ".");
    } catch {
      /* la respuesta no trae detalle */
    }
    throw new ApiError(r.status, detail);
  }
  return r;
}

export const json = async <T>(...args: Parameters<typeof call>): Promise<T> =>
  (await call(...args)).json();

export const errorText = (e: unknown) =>
  e instanceof Error ? e.message : "Algo salió mal. Inténtalo otra vez.";

/** «user:ana» → «ana». Solo para mostrarlo: quien valida es el servidor. */
export function accountName(token: string): string | null {
  try {
    const sub = JSON.parse(atob(token.split(".")[1])).sub as string;
    return sub.startsWith("user:") ? sub.slice(5) : null;
  } catch {
    return null;
  }
}
