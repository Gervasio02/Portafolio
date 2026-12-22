import { useCallback, useEffect, useRef, useState } from "react";
import {
  createGame,
  CURRENT_RULES,
  interval,
  opposite,
  tick,
  TIME_LIMIT,
  type Direction,
  type Game,
  type Mode,
  type Move,
} from "./engine";
import { api, type ReplayData, type Ticket } from "./api";
import { dailyChallenge } from "./progress";
import { createRenderer, type Pop } from "./render";
import { playBump, playEnd, playFood } from "./sound";

export type Status =
  | "ready"
  | "starting"
  | "playing"
  | "paused"
  | "resuming"
  | "over"
  | "watching"
  | "watched";

export type Finished = {
  replay: ReplayData;
  /** Nulo si no hubo conexión al empezar: la partida queda solo aquí. */
  ticket: string | null;
  daily: string | null;
  ending: "crash" | "time" | "full";
};
type Hud = {
  score: number;
  seconds: number;
  shield: boolean;
  grace: boolean;
  slow: number;
};

/** Cuánto se espera al servidor antes de empezar una partida sin guardar. */
const TICKET_WAIT = 2500;
const TICKET_MAX_AGE = 60 * 60_000;
const MAX_QUEUE = 2;

const hudOf = (game: Game, ahead = 0): Hud => ({
  score: game.score,
  seconds: Math.max(
    0,
    Math.ceil((TIME_LIMIT - game.elapsed - ahead) / 1000),
  ),
  shield: game.shield,
  grace: game.grace > 0,
  slow: game.slow,
});
const sameHud = (a: Hud, b: Hud) =>
  a.score === b.score &&
  a.seconds === b.seconds &&
  a.shield === b.shield &&
  a.grace === b.grace &&
  a.slow === b.slow;

export function useGame(muted: boolean) {
  const [mode, setMode] = useState<Mode>("classic");
  const [status, setStatusState] = useState<Status>("ready");
  const [countdown, setCountdown] = useState(0);
  const [finished, setFinished] = useState<Finished | null>(null);
  const [watched, setWatched] = useState<ReplayData | null>(null);
  const [speed, setSpeed] = useState(1);
  const [hud, setHudState] = useState<Hud>(() =>
    hudOf(createGame("classic", 1)),
  );

  const canvas = useRef<HTMLCanvasElement>(null);
  const draw = useRef<ReturnType<typeof createRenderer> | null>(null);
  const game = useRef<Game>(createGame("classic", Date.now() >>> 0));
  const previous = useRef<Game>(game.current);
  const accumulated = useRef(0);
  const queue = useRef<Direction[]>([]);
  const moves = useRef<Move[]>([]);
  const run = useRef<Ticket | { ticket: null; mode: Mode; seed: number; daily: null }>(
    { ticket: null, mode: "classic", seed: 1, daily: null },
  );
  const pop = useRef<Pop | null>(null);
  const statusRef = useRef<Status>("ready");
  const mutedRef = useRef(muted);
  const speedRef = useRef(speed);
  const watchedRef = useRef<ReplayData | null>(null);
  const attempt = useRef(0);
  const prefetched = useRef<{
    mode: Mode;
    at: number;
    ticket: Promise<Ticket | null>;
  } | null>(null);
  mutedRef.current = muted;
  speedRef.current = speed;

  const setStatus = useCallback((next: Status) => {
    statusRef.current = next;
    setStatusState(next);
  }, []);
  const setHud = useCallback(
    (next: Hud) => setHudState((old) => (sameHud(old, next) ? old : next)),
    [],
  );

  const paint = useCallback((progress = 1) => {
    if (!canvas.current) return;
    draw.current ??= createRenderer(canvas.current);
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    draw.current(
      previous.current,
      game.current,
      still ? 1 : progress,
      still ? null : pop.current,
      still ? 1000 : performance.now(),
    );
  }, []);

  const load = useCallback(
    (next: Game) => {
      game.current = previous.current = next;
      accumulated.current = 0;
      queue.current = [];
      moves.current = [];
      pop.current = null;
      setHud(hudOf(next));
      paint();
    },
    [paint, setHud],
  );

  // El lienzo sigue el tamaño real en píxeles para verse nítido.
  useEffect(() => {
    const element = canvas.current!;
    const observer = new ResizeObserver(([entry]) => {
      const size = Math.round(
        entry.contentRect.width * Math.min(devicePixelRatio || 1, 2),
      );
      if (!size || element.width === size) return;
      element.width = element.height = size;
      paint();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [paint]);

  const askTicket = useCallback(
    (selected: Mode, daily: boolean) =>
      api<Ticket>("/games/ticket", "POST", { mode: selected, daily }).catch(
        () => null,
      ),
    [],
  );
  /** Pide el pase por adelantado para que la partida parta sin espera. */
  const prefetch = useCallback(
    (selected: Mode) => {
      prefetched.current = {
        mode: selected,
        at: Date.now(),
        ticket: askTicket(selected, false),
      };
    },
    [askTicket],
  );
  useEffect(() => {
    if (status === "ready") prefetch(mode);
  }, [mode, status, prefetch]);

  const start = useCallback(
    async (daily = false) => {
      const current = ++attempt.current;
      const challenge = daily ? dailyChallenge() : null;
      const selected = challenge?.mode ?? mode;
      setMode(selected);
      setWatched(null);
      watchedRef.current = null;
      setStatus("starting");
      const ready = prefetched.current;
      prefetched.current = null;
      const usable =
        !daily &&
        ready?.mode === selected &&
        Date.now() - ready.at < TICKET_MAX_AGE;
      const wait = (promise: Promise<Ticket | null>) =>
        Promise.race([
          promise,
          new Promise<null>((resolve) =>
            setTimeout(() => resolve(null), TICKET_WAIT),
          ),
        ]);
      let ticket = await wait(
        usable ? ready.ticket : askTicket(selected, daily),
      );
      // El pase adelantado pudo fallar mientras la app despertaba.
      if (!ticket && usable) ticket = await wait(askTicket(selected, false));
      if (attempt.current !== current) return;
      run.current = ticket ?? {
        ticket: null,
        mode: selected,
        seed: challenge?.seed ?? (Math.floor(Math.random() * 4294967295) || 1),
        daily: null,
      };
      setFinished(null);
      load(createGame(run.current.mode, run.current.seed));
      setStatus("playing");
    },
    [mode, askTicket, load, setStatus],
  );

  const choose = useCallback(
    (selected: Mode) => {
      attempt.current++;
      setMode(selected);
      setFinished(null);
      setWatched(null);
      watchedRef.current = null;
      load(createGame(selected, Date.now() >>> 0));
      setStatus("ready");
    },
    [load, setStatus],
  );

  const watch = useCallback(
    (replay: ReplayData) => {
      attempt.current++;
      setWatched(replay);
      watchedRef.current = replay;
      load(createGame(replay.mode, replay.seed, replay.rules));
      setStatus("watching");
    },
    [load, setStatus],
  );
  /** Vuelve de una repetición al resultado propio, o al inicio. */
  const stopWatching = useCallback(() => {
    choose(mode);
  }, [choose, mode]);

  const pause = useCallback(() => {
    if (statusRef.current === "playing" || statusRef.current === "resuming")
      setStatus("paused");
  }, [setStatus]);
  const resume = useCallback(() => {
    if (statusRef.current !== "paused") return;
    setCountdown(3);
    setStatus("resuming");
  }, [setStatus]);
  useEffect(() => {
    if (status !== "resuming") return;
    const timer = setTimeout(() => {
      if (countdown > 1) setCountdown(countdown - 1);
      else setStatus("playing");
    }, 450);
    return () => clearTimeout(timer);
  }, [status, countdown, setStatus]);

  // Cambiar de pestaña o de ventana no debe costar la partida.
  useEffect(() => {
    const onHide = () => document.hidden && pause();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("blur", pause);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("blur", pause);
    };
  }, [pause]);

  const steer = useCallback((direction: Direction) => {
    if (statusRef.current !== "playing") return;
    // Se guardan hasta dos giros: así una vuelta en U rápida no se pierde.
    const last = queue.current.at(-1) ?? game.current.direction;
    if (
      queue.current.length >= MAX_QUEUE ||
      last === direction ||
      opposite(last, direction)
    )
      return;
    queue.current.push(direction);
  }, []);

  useEffect(() => {
    if (status !== "playing" && status !== "watching") return;
    const replay = status === "watching" ? watchedRef.current : null;
    let next = 0;
    if (replay) while (replay.moves[next]?.tick < game.current.tick) next++;
    let frame = 0;
    let last = 0;

    const step = () => {
      const before = game.current;
      let direction = before.direction;
      if (replay) {
        if (replay.moves[next]?.tick === before.tick)
          direction = replay.moves[next++].direction;
      } else {
        // Un giro contra el escudo no cambia el rumbo: el siguiente de la cola
        // puede haber quedado sin sentido y se descarta.
        let wanted = queue.current.shift();
        while (
          wanted &&
          (wanted === before.direction || opposite(before.direction, wanted))
        )
          wanted = queue.current.shift();
        if (wanted) {
          direction = wanted;
          moves.current.push({ tick: before.tick, direction });
        }
      }
      const after = tick(before, direction);
      previous.current = before;
      game.current = after;
      if (after.score > before.score) {
        pop.current = { ...before.food, at: performance.now() };
        if (!mutedRef.current) playFood(before.food.kind);
      } else if (before.shield && !after.shield && !mutedRef.current)
        playBump();
      return after;
    };

    const loop = (now: number) => {
      const delta = Math.min(now - (last || now), 100);
      last = now;
      accumulated.current += delta * (replay ? speedRef.current : 1);
      while (accumulated.current >= interval(game.current)) {
        accumulated.current -= interval(game.current);
        const after = step();
        if (replay && after.tick >= replay.ticks) {
          setHud(hudOf(after));
          paint();
          setStatus("watched");
          return;
        }
        if (after.over && !replay) {
          setHud(hudOf(after));
          paint();
          if (!mutedRef.current) playEnd();
          setFinished({
            ticket: run.current.ticket,
            daily: run.current.daily,
            ending: after.won ? "full" : after.timeUp ? "time" : "crash",
            replay: {
              mode: after.mode,
              seed: run.current.seed,
              ticks: after.tick,
              score: after.score,
              rules: CURRENT_RULES,
              moves: moves.current,
              player: null,
            },
          });
          setStatus("over");
          prefetch(after.mode);
          return;
        }
      }
      setHud(hudOf(game.current, accumulated.current));
      paint(accumulated.current / interval(game.current));
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [status, watched, paint, prefetch, setHud, setStatus]);

  return {
    canvas,
    mode,
    status,
    hud,
    countdown,
    finished,
    watched,
    speed,
    setSpeed,
    start,
    choose,
    watch,
    stopWatching,
    pause,
    resume,
    steer,
  };
}
export type GameControl = ReturnType<typeof useGame>;
