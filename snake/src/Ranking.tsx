import {
  api,
  useLoad,
  type Board,
  type RankingRow,
  type User,
} from "./api";
import { Tail } from "./Drawings";
import { MODE_LABEL, MODES } from "./progress";

const BOARDS: { id: Board; label: string }[] = [
  ...MODES.map((mode) => ({ id: mode, label: MODE_LABEL[mode] })),
  { id: "daily", label: "Desafío de hoy" },
];

export function Ranking({
  board,
  onBoard,
  user,
  onWatch,
  onPlay,
  onDemo,
}: {
  board: Board;
  onBoard: (board: Board) => void;
  user: User | null;
  onWatch: (id: string) => Promise<void>;
  onPlay: (board: Board) => void;
  onDemo: () => void;
}) {
  const ranking = useLoad(
    () => api<RankingRow[]>(`/ranking?mode=${board}`),
    [board],
  );
  const signed = user !== null && user.role !== "demo";
  const mine = useLoad(
    () =>
      signed
        ? api<{ id: string; score: number; position: number } | null>(
            `/ranking/me?mode=${board}`,
          )
        : Promise.resolve(null),
    [board, user?.id],
  );
  const rows = ranking.data;

  return (
    <main className="page">
      <h1>Ranking</h1>
      <p className="lead">
        Mientras más puntos, más larga la culebra. Es la mejor partida de cada
        persona, y el servidor la vuelve a jugar paso a paso antes de aceptarla.
      </p>
      <fieldset className="tabs">
        <legend className="sr">Tabla</legend>
        {BOARDS.map((item) => (
          <label key={item.id}>
            <input
              type="radio"
              name="tabla"
              checked={board === item.id}
              onChange={() => onBoard(item.id)}
            />
            <span>{item.label}</span>
          </label>
        ))}
      </fieldset>
      <div className="results" aria-busy={ranking.loading}>
        {ranking.error ? (
          <div className="empty" role="alert">
            <p>{ranking.error}</p>
            <button className="button" onClick={ranking.reload}>
              Volver a cargar
            </button>
          </div>
        ) : !rows ? (
          <p className="empty">Cargando el ranking…</p>
        ) : rows.length === 0 ? (
          <div className="empty">
            <p>
              {board === "daily"
                ? "Nadie ha jugado el desafío de hoy. El primer puesto está libre."
                : `Todavía no hay partidas en ${MODE_LABEL[board]}. El primer puesto está libre.`}
            </p>
            <button className="button" onClick={() => onPlay(board)}>
              Jugar ahora
            </button>
          </div>
        ) : (
          <ol className="ranking">
            {rows.map((row, index) => (
              <li
                key={row.id}
                className={row.id === mine.data?.id ? "me" : ""}
              >
                <span className="place">{index + 1}</span>
                <span className="who">
                  <b>{row.user.name}</b>
                  <small>
                    {row.id === mine.data?.id ? "Tu mejor partida, " : ""}
                    {new Date(row.createdAt).toLocaleDateString("es-CL", {
                      day: "numeric",
                      month: "long",
                    })}
                  </small>
                </span>
                <Tail ratio={row.score / Math.max(1, rows[0].score)} />
                <strong>{row.score}</strong>
                <button
                  className="button small"
                  onClick={() => void onWatch(row.id)}
                  aria-label={`Ver la partida de ${row.user.name}`}
                >
                  Ver
                </button>
              </li>
            ))}
          </ol>
        )}
      </div>
      {signed && !mine.loading && !ranking.error && rows && rows.length > 0 && (
        <p className="my-place">
          {mine.data
            ? `Tu puesto: ${mine.data.position}, con ${mine.data.score} puntos.`
            : "Aún no tienes una partida guardada en esta tabla."}
        </p>
      )}
      {user?.role !== "admin" && (
        <p className="aside-note">
          Los nombres ofensivos y las partidas sospechosas se revisan a mano.{" "}
          <button className="link" onClick={onDemo}>
            Mira el panel de moderación
          </button>{" "}
          en modo de solo lectura.
        </p>
      )}
    </main>
  );
}
