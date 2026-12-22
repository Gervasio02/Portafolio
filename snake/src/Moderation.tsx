import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, messageOf, useLoad, type User } from "./api";
import type { Mode } from "./engine";
import { MODE_LABEL } from "./progress";

type Summary = {
  players: number;
  games: number;
  toReview: number;
  hidden: number;
  blocked: number;
};
type AdminGame = {
  id: string;
  mode: Mode;
  score: number;
  ticks: number;
  flags: string[];
  timed: boolean;
  daily: string | null;
  reviewedAt: string | null;
  hiddenAt: string | null;
  hiddenReason: string | null;
  createdAt: string;
  player: {
    id: string | null;
    name: string;
    alias: string | null;
    blocked: boolean;
  };
};
type AdminPlayer = {
  id: string;
  name: string;
  alias: string | null;
  blockedAt: string | null;
  createdAt: string;
  played: number;
  best: number;
};
type LogRow = {
  id: string;
  actorName: string;
  action: string;
  targetName: string | null;
  reason: string | null;
  createdAt: string;
};
type Pending = {
  title: string;
  detail: string;
  confirm: string;
  path: string;
  action: string;
  needsReason: boolean;
};

const FLAGS: Record<string, string> = {
  ruta_casi_perfecta: "Fue casi siempre por el camino más corto",
  puntaje_extraordinario: "Puntaje fuera de lo común",
};
const ACTIONS: Record<string, string> = {
  "game.hide": "Ocultó una partida",
  "game.restore": "Devolvió una partida al ranking",
  "game.approve": "Dio por buena una partida",
  "player.hide_name": "Ocultó un nombre",
  "player.restore_name": "Devolvió un nombre",
  "player.block": "Sacó una cuenta del ranking",
  "player.unblock": "Devolvió una cuenta al ranking",
};
const when = (value: string) =>
  new Date(value).toLocaleString("es-CL", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

export function Moderation({
  user,
  onWatch,
}: {
  user: User;
  onWatch: (id: string) => Promise<void>;
}) {
  const [tab, setTab] = useState<"games" | "players" | "log">("games");
  const [version, setVersion] = useState(0);
  const [pending, setPending] = useState<Pending | null>(null);
  const [notice, setNotice] = useState("");
  const summary = useLoad(() => api<Summary>("/admin/summary"), [version]);
  const readOnly = user.role !== "admin";
  const shared = { version, readOnly, ask: setPending };
  const total = summary.data;
  return (
    <main className="page">
      <h1>Moderación</h1>
      {readOnly ? (
        <p className="notice">
          Estás mirando el panel real en modo de solo lectura. Los nombres
          ocultos y los motivos no se muestran, y los botones que modifican
          están desactivados.
        </p>
      ) : (
        <p className="lead">
          Ocultar no borra: todo se puede devolver y queda en la bitácora.
        </p>
      )}
      {total && (
        <dl className="stats">
          <div>
            <dt>Por revisar</dt>
            <dd>{total.toReview}</dd>
          </div>
          <div>
            <dt>Partidas</dt>
            <dd>{total.games}</dd>
          </div>
          <div>
            <dt>Ocultas</dt>
            <dd>{total.hidden}</dd>
          </div>
          <div>
            <dt>Cuentas</dt>
            <dd>{total.players}</dd>
          </div>
          <div>
            <dt>Fuera del ranking</dt>
            <dd>{total.blocked}</dd>
          </div>
        </dl>
      )}
      <fieldset className="tabs">
        <legend className="sr">Sección</legend>
        {(
          [
            ["games", "Partidas"],
            ["players", "Cuentas"],
            ["log", "Bitácora"],
          ] as const
        ).map(([id, label]) => (
          <label key={id}>
            <input
              type="radio"
              name="seccion"
              checked={tab === id}
              onChange={() => setTab(id)}
            />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>
      <p className="sr" role="status">
        {notice}
      </p>
      {tab === "games" && <Games {...shared} onWatch={onWatch} />}
      {tab === "players" && <Players {...shared} />}
      {tab === "log" && <Log version={version} />}
      {pending && (
        <Confirm
          pending={pending}
          onClose={() => setPending(null)}
          onDone={() => {
            setPending(null);
            setNotice("Cambio guardado.");
            setVersion((v) => v + 1);
          }}
        />
      )}
    </main>
  );
}

type SectionProps = {
  version: number;
  readOnly: boolean;
  ask: (pending: Pending) => void;
};

function Games({
  version,
  readOnly,
  ask,
  onWatch,
}: SectionProps & { onWatch: (id: string) => Promise<void> }) {
  const [filter, setFilter] = useState(readOnly ? "todas" : "por_revisar");
  const [page, setPage] = useState(1);
  const list = useLoad(
    () =>
      api<{ games: AdminGame[]; pages: number; total: number }>(
        `/admin/games?filter=${filter}&page=${page}`,
      ),
    [filter, page, version],
  );
  return (
    <section>
      <label className="filter">
        Mostrar
        <select
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="por_revisar">Por revisar</option>
          <option value="ocultas">Ocultas</option>
          <option value="todas">Todas</option>
        </select>
      </label>
      <Result
        list={list}
        count={list.data?.games.length}
        empty={
          filter === "por_revisar"
            ? "No queda nada por revisar."
            : filter === "ocultas"
              ? "No hay partidas ocultas."
              : "Todavía no hay partidas guardadas."
        }
      >
        <ul className="records">
          {list.data?.games.map((game) => (
            <li key={game.id}>
              <strong>{game.score}</strong>
              <div>
                <b>{game.player.name}</b>
                {game.player.alias && game.player.alias !== game.player.name
                  ? ` (se ve como ${game.player.alias})`
                  : ""}
                <small>
                  {MODE_LABEL[game.mode]}
                  {game.daily && ", desafío diario"}, {game.ticks} pasos,{" "}
                  {when(game.createdAt)}
                </small>
                {game.flags.map((flag) => (
                  <small className="flag" key={flag}>
                    {FLAGS[flag] ?? flag}
                  </small>
                ))}
                {!game.timed && (
                  <small>Anterior al control de tiempo del servidor</small>
                )}
                {game.hiddenAt && (
                  <small className="flag">
                    Oculta{game.hiddenReason && `: ${game.hiddenReason}`}
                  </small>
                )}
                {game.player.blocked && (
                  <small className="flag">Cuenta fuera del ranking</small>
                )}
              </div>
              <div className="row-actions">
                <button
                  className="button small"
                  onClick={() => void onWatch(game.id)}
                >
                  Ver partida
                </button>
                {!game.hiddenAt &&
                  game.flags.length > 0 &&
                  !game.reviewedAt && (
                    <button
                      className="button small quiet"
                      disabled={readOnly}
                      onClick={() =>
                        ask({
                          title: "¿Dar por buena esta partida?",
                          detail: `${game.score} puntos de ${game.player.name}. Sigue en el ranking y sale de la lista por revisar.`,
                          confirm: "Dar por buena",
                          path: `/admin/games/${game.id}`,
                          action: "approve",
                          needsReason: false,
                        })
                      }
                    >
                      Está bien
                    </button>
                  )}
                <button
                  className="button small quiet"
                  disabled={readOnly}
                  onClick={() =>
                    ask(
                      game.hiddenAt
                        ? {
                            title: "¿Devolver esta partida al ranking?",
                            detail: `${game.score} puntos de ${game.player.name}.`,
                            confirm: "Devolver al ranking",
                            path: `/admin/games/${game.id}`,
                            action: "restore",
                            needsReason: false,
                          }
                        : {
                            title: "¿Ocultar esta partida?",
                            detail: `${game.score} puntos de ${game.player.name}. Deja de contar en el ranking; la persona la sigue viendo en su cuenta.`,
                            confirm: "Ocultar partida",
                            path: `/admin/games/${game.id}`,
                            action: "hide",
                            needsReason: true,
                          },
                    )
                  }
                >
                  {game.hiddenAt ? "Devolver" : "Ocultar"}
                </button>
              </div>
            </li>
          ))}
        </ul>
        <Pages page={page} pages={list.data?.pages ?? 1} onPage={setPage} />
      </Result>
    </section>
  );
}

function Players({ version, readOnly, ask }: SectionProps) {
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(text.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [text]);
  const list = useLoad(
    () =>
      api<{ players: AdminPlayer[]; pages: number; total: number }>(
        `/admin/players?page=${page}&search=${encodeURIComponent(search)}`,
      ),
    [search, page, version],
  );
  return (
    <section>
      <label className="filter">
        Buscar por nombre
        <input
          type="search"
          value={text}
          maxLength={24}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <Result
        list={list}
        count={list.data?.players.length}
        empty={
          search
            ? `Ninguna cuenta coincide con «${search}».`
            : "Todavía no hay cuentas."
        }
      >
        <ul className="records">
          {list.data?.players.map((player) => {
            const path = `/admin/players/${player.id}`;
            return (
              <li key={player.id}>
                <strong>{player.best}</strong>
                <div>
                  <b>{player.name}</b>
                  <small>
                    {player.played === 1
                      ? "1 partida"
                      : `${player.played} partidas`}
                    , cuenta creada el {when(player.createdAt)}
                  </small>
                  {player.alias && (
                    <small className="flag">
                      Nombre oculto. Se ve como {player.alias}
                    </small>
                  )}
                  {player.blockedAt && (
                    <small className="flag">
                      Fuera del ranking desde el {when(player.blockedAt)}
                    </small>
                  )}
                </div>
                <div className="row-actions">
                  <button
                    className="button small quiet"
                    disabled={readOnly}
                    onClick={() =>
                      ask(
                        player.alias
                          ? {
                              title: `¿Volver a mostrar «${player.name}»?`,
                              detail: "El nombre original vuelve al ranking.",
                              confirm: "Mostrar nombre",
                              path,
                              action: "restore_name",
                              needsReason: false,
                            }
                          : {
                              title: `¿Ocultar el nombre «${player.name}»?`,
                              detail:
                                "En el ranking aparecerá un nombre neutro. La persona sigue entrando con el suyo.",
                              confirm: "Ocultar nombre",
                              path,
                              action: "hide_name",
                              needsReason: true,
                            },
                      )
                    }
                  >
                    {player.alias ? "Mostrar nombre" : "Ocultar nombre"}
                  </button>
                  <button
                    className="button small quiet"
                    disabled={readOnly}
                    onClick={() =>
                      ask(
                        player.blockedAt
                          ? {
                              title: `¿Devolver a ${player.name} al ranking?`,
                              detail:
                                "Sus partidas vuelven a contar y puede guardar nuevas.",
                              confirm: "Devolver al ranking",
                              path,
                              action: "unblock",
                              needsReason: false,
                            }
                          : {
                              title: `¿Sacar a ${player.name} del ranking?`,
                              detail:
                                "Todas sus partidas dejan de verse y no podrá guardar nuevas.",
                              confirm: "Sacar del ranking",
                              path,
                              action: "block",
                              needsReason: true,
                            },
                      )
                    }
                  >
                    {player.blockedAt ? "Devolver" : "Sacar del ranking"}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
        <Pages page={page} pages={list.data?.pages ?? 1} onPage={setPage} />
      </Result>
    </section>
  );
}

function Log({ version }: { version: number }) {
  const list = useLoad(() => api<LogRow[]>("/admin/log"), [version]);
  return (
    <Result
      list={list}
      count={list.data?.length}
      empty="Nadie ha moderado nada todavía."
    >
      <ul className="history">
        {list.data?.map((row) => (
          <li key={row.id}>
            <span>
              <b>{ACTIONS[row.action] ?? row.action}</b>
              {row.targetName && `: ${row.targetName}`}
              <small>
                {row.actorName}, {when(row.createdAt)}
              </small>
              {row.reason && <small>Motivo: {row.reason}</small>}
            </span>
          </li>
        ))}
      </ul>
    </Result>
  );
}

function Result({
  list,
  count,
  empty,
  children,
}: {
  list: { error: string; loading: boolean; reload: () => void };
  count: number | undefined;
  empty: string;
  children: React.ReactNode;
}) {
  if (list.error)
    return (
      <div className="empty" role="alert">
        <p>{list.error}</p>
        <button className="button" onClick={list.reload}>
          Volver a cargar
        </button>
      </div>
    );
  if (count === undefined) return <p className="empty">Cargando…</p>;
  if (count === 0) return <p className="empty">{empty}</p>;
  return <div aria-busy={list.loading}>{children}</div>;
}

function Pages({
  page,
  pages,
  onPage,
}: {
  page: number;
  pages: number;
  onPage: (page: number) => void;
}) {
  if (pages < 2) return null;
  return (
    <nav className="pages" aria-label="Páginas">
      <button
        className="button small"
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
      >
        Anterior
      </button>
      <span>
        Página {page} de {pages}
      </span>
      <button
        className="button small"
        disabled={page >= pages}
        onClick={() => onPage(page + 1)}
      >
        Siguiente
      </button>
    </nav>
  );
}

function Confirm({
  pending,
  onClose,
  onDone,
}: {
  pending: Pending;
  onClose: () => void;
  onDone: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => dialog.current?.showModal(), []);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending.needsReason && reason.trim().length < 4)
      return setError("Escribe el motivo (al menos 4 letras).");
    setBusy(true);
    try {
      await api(pending.path, "PATCH", {
        action: pending.action,
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      });
      onDone();
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  }
  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="confirmar">
      <form noValidate onSubmit={(e) => void submit(e)}>
        <h2 id="confirmar">{pending.title}</h2>
        <p>{pending.detail}</p>
        {pending.needsReason && (
          <>
            <label htmlFor="reason">Motivo (queda en la bitácora)</label>
            <input
              id="reason"
              value={reason}
              maxLength={200}
              aria-invalid={error !== ""}
              onChange={(e) => setReason(e.target.value)}
            />
          </>
        )}
        {error && (
          <span className="field-error" role="alert">
            {error}
          </span>
        )}
        <div className="dialog-actions">
          <button className="button" disabled={busy}>
            {busy ? "Guardando…" : pending.confirm}
          </button>
          <button
            type="button"
            className="button quiet"
            onClick={() => dialog.current?.close()}
          >
            Cancelar
          </button>
        </div>
      </form>
    </dialog>
  );
}
