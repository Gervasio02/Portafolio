import { useCallback, useEffect, useState } from "react";
import type { Mode, Move, Rules } from "./engine";
import type { ModeStats } from "./progress";

const base = import.meta.env.VITE_API_URL || "";

export type User = {
  id: string;
  name: string;
  role: "player" | "admin" | "demo";
};
export type Board = Mode | "daily";
export type RankingRow = {
  id: string;
  score: number;
  createdAt: string;
  user: { name: string };
};
export type Profile = {
  publicName: string;
  blocked: boolean;
  stats: { best: number; average: number; played: number };
  modes: ModeStats[];
  games: {
    id: string;
    mode: Mode;
    score: number;
    daily: string | null;
    hidden: boolean;
    createdAt: string;
  }[];
};
export type Ticket = {
  ticket: string;
  mode: Mode;
  seed: number;
  daily: string | null;
};
export type ReplayData = {
  mode: Mode;
  seed: number;
  ticks: number;
  score: number;
  rules: Rules;
  moves: Move[];
  player: string | null;
};

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public field?: string,
  ) {
    super(message);
  }
}
export const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : "Algo salió mal.";

let token = "";
let onSessionLost = () => {};

async function send(path: string, method: string, body?: unknown) {
  try {
    return await fetch(`${base}/api${path}`, {
      method,
      credentials: "include",
      headers: {
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(
      "No hay conexión con el servidor. Revisa tu internet e intenta de nuevo.",
      0,
    );
  }
}

/** Una sola renovación a la vez, incluso con el juego abierto en dos pestañas. */
async function renew(): Promise<User | null> {
  const run = async () => {
    const response = await send("/auth/refresh", "POST");
    if (response.status !== 200) return null;
    const data = await response.json();
    token = data.accessToken;
    return data.user as User;
  };
  return navigator.locks ? navigator.locks.request("snake-sesion", run) : run();
}

export async function api<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  let response = await send(path, method, body);
  if (response.status === 401 && token && !path.startsWith("/auth/")) {
    token = "";
    if (await renew()) response = await send(path, method, body);
    else onSessionLost();
  }
  if (response.status === 204) return null as T;
  const data = await response.json().catch(() => null);
  if (!response.ok)
    throw new ApiError(
      data?.error ?? "El servidor no respondió bien. Intenta en un momento.",
      response.status,
      data?.field,
    );
  return data as T;
}

export function useSession() {
  const [user, setUser] = useState<User | null>(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    onSessionLost = () => {
      setUser(null);
      setNotice("Tu sesión venció. Entra de nuevo para seguir guardando.");
    };
    renew()
      .then(setUser)
      .catch(() => {});
  }, []);

  const open = useCallback(async (path: string, body?: unknown) => {
    const data = await api<{ user: User; accessToken: string }>(
      `/auth/${path}`,
      "POST",
      body,
    );
    token = data.accessToken;
    setUser(data.user);
    setNotice("");
  }, []);
  const close = useCallback(async (message = "Cerraste tu sesión.") => {
    await send("/auth/logout", "POST").catch(() => {});
    token = "";
    setUser(null);
    setNotice(message);
  }, []);
  return { user, notice, open, close };
}
export type Session = ReturnType<typeof useSession>;

/** Carga datos y distingue entre cargando, error y listo. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{
    data: T | null;
    error: string;
    loading: boolean;
  }>({ data: null, error: "", loading: true });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let current = true;
    setState((old) => ({ ...old, error: "", loading: true }));
    load().then(
      (data) => current && setState({ data, error: "", loading: false }),
      (error) =>
        current &&
        setState({ data: null, error: messageOf(error), loading: false }),
    );
    return () => {
      current = false;
    };
  }, [...deps, version]);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { ...state, reload };
}
