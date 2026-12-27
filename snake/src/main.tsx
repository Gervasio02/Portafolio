import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/asap/wght.css";
import "@fontsource/sansita/latin-800.css";
import "./style.css";
import { Account } from "./Account";
import {
  api,
  ApiError,
  messageOf,
  useSession,
  type Board,
  type ReplayData,
} from "./api";
import { KEYS } from "./BoardControls";
import { Hills } from "./Drawings";
import { Guide, type GuideRole } from "./Guide";
import { Moderation } from "./Moderation";
import { Play } from "./Play";
import { dailyChallenge } from "./progress";
import { Ranking } from "./Ranking";
import { read, readBest, write, writeBest } from "./storage";
import { tutorialDone, tutorialStarted } from "./Tutorial";
import { useGame } from "./useGame";

export type SaveState =
  | { kind: "none" | "guest" | "local" | "saving" | "saved" }
  | { kind: "error"; message: string; retry: boolean };

type View = "jugar" | "ranking" | "guia" | "cuenta" | "moderacion";
const VIEWS: View[] = ["jugar", "ranking", "guia", "cuenta", "moderacion"];
const viewFromHash = (): View =>
  VIEWS.find((view) => location.hash === `#${view}`) ?? "jugar";

/** Evita que la última tecla de la partida empiece otra sin querer. */
const RESTART_DELAY = 700;

function App() {
  const [view, setView] = useState<View>(viewFromHash);
  const [muted, setMuted] = useState(() => read("snake-muted") === "1");
  const [board, setBoard] = useState<Board>("classic");
  const [save, setSave] = useState<SaveState>({ kind: "none" });
  const [savedCount, setSavedCount] = useState(0);
  const [alert, setAlert] = useState("");
  const [challenge, setChallenge] = useState(() => dailyChallenge());
  const [challengeDone, setChallengeDone] = useState(
    () => read("snake-daily-complete") === dailyChallenge().date,
  );
  const session = useSession();
  const game = useGame(muted);
  const { status, finished, mode } = game;
  const [best, setBest] = useState(() => readBest("classic"));
  const [record, setRecord] = useState(false);
  const [guideRole, setGuideRole] = useState<GuideRole | null>(null);

  const go = useCallback((next: View) => {
    location.hash = next;
  }, []);
  useEffect(() => {
    const onHash = () => {
      setView(viewFromHash());
      setAlert("");
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => {
    if (view !== "jugar") game.pause();
  }, [view, game.pause]);
  useEffect(() => {
    document.body.classList.toggle(
      "is-playing",
      view === "jugar" && (status === "playing" || status === "resuming"),
    );
  }, [view, status]);

  useEffect(() => {
    setBest(readBest(mode));
  }, [mode]);
  // El desafío cambia a medianoche aunque la página siga abierta.
  useEffect(() => {
    if (status !== "ready") return;
    const today = dailyChallenge();
    setChallenge((old) => (old.date === today.date ? old : today));
    setChallengeDone(read("snake-daily-complete") === today.date);
  }, [status]);

  useEffect(() => {
    if (!finished) return;
    const { score, mode: played } = finished.replay;
    const isRecord = score > readBest(played);
    setRecord(isRecord);
    if (isRecord) {
      writeBest(played, score);
      setBest(score);
    }
    const today = dailyChallenge();
    if (finished.daily === today.date && score >= today.target) {
      write("snake-daily-complete", today.date);
      setChallengeDone(true);
    }
  }, [finished]);

  // Guardado: una vez por partida, o al iniciar sesión si quedó esperando.
  const submitted = useRef("");
  const submit = useCallback(async () => {
    if (!finished?.ticket) return;
    const { ticks, score, moves } = finished.replay;
    submitted.current = finished.ticket;
    setSave({ kind: "saving" });
    try {
      await api("/games", "POST", {
        ticket: finished.ticket,
        ticks,
        score,
        moves,
      });
      setSave({ kind: "saved" });
      setSavedCount((count) => count + 1);
    } catch (error) {
      const code = error instanceof ApiError ? error.status : 0;
      setSave({
        kind: "error",
        message: messageOf(error),
        retry: code === 0 || code === 429 || code >= 500,
      });
    }
  }, [finished]);
  const userId = session.user?.role === "demo" ? null : session.user?.id;
  useEffect(() => {
    if (!finished || finished.replay.score === 0) setSave({ kind: "none" });
    else if (!finished.ticket) setSave({ kind: "local" });
    else if (submitted.current === finished.ticket) return;
    else if (!userId) setSave({ kind: "guest" });
    else void submit();
  }, [finished, userId, submit]);

  const watch = useCallback(
    async (id: string) => {
      setAlert("");
      try {
        const replay = await api<ReplayData>(`/games/${id}/replay`);
        go("jugar");
        game.watch(replay);
      } catch (error) {
        setAlert(messageOf(error));
      }
    },
    [game.watch, go],
  );
  const openDemo = async () => {
    try {
      if (session.user?.role !== "demo") {
        if (session.user) await session.close();
        await session.open("demo");
      }
      go("moderacion");
    } catch (error) {
      setAlert(messageOf(error));
    }
  };

  const overAt = useRef(0);
  useEffect(() => {
    if (status === "over") overAt.current = performance.now();
  }, [status]);
  useEffect(() => {
    if (view !== "jugar") return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        target.closest?.("dialog, textarea, select, input:not([type=radio])")
      )
        return;
      const key = event.key.toLowerCase();
      const direction = KEYS[key];
      if (direction && status === "playing") {
        event.preventDefault();
        game.steer(direction);
        return;
      }
      if (event.repeat) return;
      // Espacio y Enter sobre un botón o enlace conservan su función normal.
      const onControl = target.closest?.(
        "button, a, input:not([type=radio])",
      );
      const space = event.code === "Space" && !onControl;
      if (space || key === "p" || key === "escape") {
        if (status === "playing" || status === "resuming") {
          event.preventDefault();
          game.pause();
        } else if (status === "paused") {
          event.preventDefault();
          game.resume();
        } else if (
          space &&
          (status === "ready" ||
            (status === "over" &&
              performance.now() - overAt.current > RESTART_DELAY))
        ) {
          event.preventDefault();
          void game.start(status === "over" && finished?.daily != null);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view, status, finished, game]);

  const play = () => {
    // Con una repetición abierta no se vería el botón para empezar a jugar.
    if (status === "watching" || status === "watched") game.stopWatching();
    go("jugar");
  };
  const { user } = session;
  const canModerate = user?.role === "admin" || user?.role === "demo";
  const links: [View, string][] = [
    ["jugar", "Jugar"],
    ["ranking", "Ranking"],
    ["guia", "Guía"],
    ["cuenta", user && user.role !== "demo" ? "Mi cuenta" : "Entrar"],
    ...(canModerate ? ([["moderacion", "Moderar"]] as [View, string][]) : []),
  ];
  return (
    <>
      <header>
        <a className="brand" href="#jugar" aria-label="Snake, ir al juego">
          Snake
        </a>
        <a
          className="volver-portafolio"
          href="https://gervasio.sbs/#snake"
          title="Volver al portafolio de Gervasio Torres"
        >
          Portafolio
        </a>
        <nav aria-label="Secciones">
          {links.map(([id, label]) => (
            <a
              key={id}
              href={`#${id}`}
              aria-current={view === id ? "page" : undefined}
            >
              {label}
            </a>
          ))}
        </nav>
      </header>
      {alert && (
        <p className="toast" role="alert">
          {alert}{" "}
          <button className="link" onClick={() => setAlert("")}>
            Cerrar
          </button>
        </p>
      )}
      <Play
        game={game}
        hidden={view !== "jugar"}
        best={best}
        record={record}
        save={save}
        onRetrySave={() => void submit()}
        challenge={challenge}
        challengeDone={challengeDone}
        muted={muted}
        onMute={() => {
          write("snake-muted", muted ? "0" : "1");
          setMuted(!muted);
        }}
        onAccount={() => go("cuenta")}
        guide={
          tutorialDone() ? "lista" : tutorialStarted() ? "empezada" : "nueva"
        }
        onGuide={() => {
          setGuideRole("jugador");
          go("guia");
        }}
      />
      {view === "guia" && (
        <Guide
          role={guideRole ?? (canModerate ? "moderador" : "jugador")}
          onRole={setGuideRole}
          muted={muted}
          onPlay={play}
          onPanel={() => (canModerate ? go("moderacion") : void openDemo())}
        />
      )}
      {view === "ranking" && (
        <Ranking
          board={board}
          onBoard={setBoard}
          user={user}
          onWatch={watch}
          onPlay={(selected) => {
            go("jugar");
            if (selected === "daily") void game.start(true);
            else game.choose(selected);
          }}
          onDemo={() => void openDemo()}
        />
      )}
      {view === "cuenta" && (
        <Account
          session={session}
          pendingScore={
            save.kind === "guest" ? (finished?.replay.score ?? null) : null
          }
          savedCount={savedCount}
          onWatch={watch}
          onPlay={play}
          onDemo={openDemo}
        />
      )}
      {view === "moderacion" &&
        (canModerate ? (
          <Moderation
            user={user}
            onWatch={watch}
            onGuide={() => {
              setGuideRole("moderador");
              go("guia");
            }}
          />
        ) : (
          <main className="page">
            <h1>Moderación</h1>
            <p className="lead">
              Este panel es para administración. También puedes recorrerlo en
              modo de solo lectura.
            </p>
            <button className="button" onClick={() => void openDemo()}>
              Mirar el panel
            </button>
          </main>
        ))}
      <footer>
        <Hills />
        <p>
          Hecho por Gervasio Torres. La culebra de cola larga, el espino, la
          murta, el boldo y el pehuén que da el piñón son nativos de Chile.
        </p>
      </footer>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
if ("serviceWorker" in navigator && import.meta.env.PROD)
  window.addEventListener("load", () => {
    // Sin service worker el juego funciona igual, solo que no sin conexión.
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
