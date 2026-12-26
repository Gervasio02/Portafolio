import { PracticeReview } from "./Practice";
import { Tutorial } from "./Tutorial";

export type GuideRole = "jugador" | "moderador";

/** Lugar fijo de la guía: siempre está en el menú y se puede repetir. */
export function Guide({
  role,
  onRole,
  muted,
  onPlay,
  onPanel,
}: {
  role: GuideRole;
  onRole: (role: GuideRole) => void;
  muted: boolean;
  onPlay: () => void;
  onPanel: () => void;
}) {
  return (
    <main className="page guide">
      <div className="page-head">
        <h1>{role === "jugador" ? "Aprende jugando" : "Ronda de práctica"}</h1>
        <div className="tabs" role="group" aria-label="Qué quieres aprender">
          <button
            className="tab"
            aria-pressed={role === "jugador"}
            onClick={() => onRole("jugador")}
          >
            Jugar
          </button>
          <button
            className="tab"
            aria-pressed={role === "moderador"}
            onClick={() => onRole("moderador")}
          >
            Moderar
          </button>
        </div>
      </div>
      {role === "jugador" ? (
        <Tutorial muted={muted} onPlay={onPlay} />
      ) : (
        <PracticeReview onPanel={onPanel} />
      )}
    </main>
  );
}
