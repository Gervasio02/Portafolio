import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { api, messageOf, useLoad, type User } from "./api";
import type { Mode } from "./engine";
import { practiceSeen, skipPractice } from "./Practice";
import { MODE_LABEL } from "./progress";
import { FLAGS, turnOf, type Turn } from "./revision";

type Summary = {
  players: number;
  games: number;
  toReview: number;
  hidden: number;
  blocked: number;
};
/** En la demostración faltan los datos que permitirían reconocer a alguien. */
type AdminGame = {
  id: string | null;
  mode: Mode | null;
  score: number | null;
  ticks: number | null;
  flags: string[];
  timed: boolean;
  daily: string | null;
  reviewedAt: string | null;
  hiddenAt: string | null;
  hiddenReason: string | null;
  createdAt: string | null;
  player: {
    id: string | null;
    name: string;
    alias: string | null;
    blocked: boolean;
  };
};
type AdminPlayer = {
  id: string | null;
  name: string;
  alias: string | null;
  blockedAt: string | null;
  createdAt: string | null;
  played: number | null;
  best: number | null;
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

type Tab = "por_revisar" | "ocultas" | "todas" | "players" | "log";

const GROUPS: { turn: Turn; title: string; detail: string }[] = [
  {
    turn: "primero",
    title: "Mira estas primero",
    detail:
      "Van casi siempre derecho a la fruta. Es la señal más clara de un programa.",
  },
  {
    turn: "despues",
    title: "Después, estas",
    detail:
      "Tienen un puntaje fuera de lo común, pero puede ser alguien que juega muy bien.",
  },
  { turn: "sin_senales", title: "Sin señales", detail: "Pueden esperar." },
  {
    turn: "resueltas",
    title: "Ya resueltas",
    detail: "Alguien las revisó o están fuera del ranking.",
  },
];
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
  onGuide,
}: {
  user: User;
  onWatch: (id: string) => Promise<void>;
  onGuide: () => void;
}) {
  const [tab, setTab] = useState<Tab>("por_revisar");
  const [offer, setOffer] = useState(() => !practiceSeen());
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
          Estás mirando el panel real en modo de solo lectura. Para no exponer a
          nadie, las partidas que siguen en el ranking aparecen sin nombre,
          puntaje ni repetición; las retiradas, solo sin nombre.
        </p>
      ) : (
        <p className="lead">
          Ocultar no borra: todo se puede devolver y queda en la bitácora.
        </p>
      )}
      {offer && (
        <div className="offer">
          <p>
            <b>¿Primera vez aquí?</b> Practica con un caso inventado: toma unos
            dos minutos y no toca el ranking.
          </p>
          <button className="button small" onClick={onGuide}>
            Hacer la ronda de práctica
          </button>
          <button
            className="link"
            onClick={() => {
              skipPractice();
              setOffer(false);
            }}
          >
            Ahora no
          </button>
        </div>
      )}
      {total && (
        <p className="round">
          <strong>
            {total.toReview === 0
              ? "No queda nada por revisar."
              : total.toReview === 1
                ? "Hay 1 partida por revisar."
                : `Hay ${total.toReview} partidas por revisar.`}
          </strong>{" "}
          {total.blocked === 0
            ? "Ninguna cuenta está fuera del ranking."
            : total.blocked === 1
              ? "Hay 1 cuenta fuera del ranking."
              : `Hay ${total.blocked} cuentas fuera del ranking.`}
        </p>
      )}
      <fieldset className="tabs">
        <legend className="sr">Sección</legend>
        {(
          [
            ["por_revisar", "Por revisar", total?.toReview],
            ["ocultas", "Ocultas", total?.hidden],
            ["todas", "Todas las partidas", total?.games],
            ["players", "Cuentas", total?.players],
            ["log", "Bitácora", undefined],
          ] as [Tab, string, number | undefined][]
        ).map(([id, label, count]) => (
          <label key={id}>
            <input
              type="radio"
              name="seccion"
              checked={tab === id}
              onChange={() => setTab(id)}
            />
            <span>
              {label}
              {count !== undefined && ` (${count})`}
            </span>
          </label>
        ))}
      </fieldset>
      <p className="sr" role="status">
        {notice}
      </p>
      {tab !== "players" && tab !== "log" && (
        <Games
          key={tab}
          {...shared}
          filter={tab}
          onAll={() => setTab("todas")}
          onWatch={onWatch}
        />
      )}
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
  filter,
  onAll,
  onWatch,
}: SectionProps & {
  filter: "por_revisar" | "ocultas" | "todas";
  onAll: () => void;
  onWatch: (id: string) => Promise<void>;
}) {
  const [page, setPage] = useState(1);
  const list = useLoad(
    () =>
      api<{ games: AdminGame[]; pages: number; total: number }>(
        `/admin/games?filter=${filter}&page=${page}`,
      ),
    [filter, page, version],
  );
  const games = list.data?.games ?? [];
  return (
    <section>
      <Result
        list={list}
        count={list.data?.games.length}
        empty={
          filter === "por_revisar" ? (
            <>
              No queda nada por revisar.{" "}
              <button className="link" onClick={onAll}>
                Ver todas las partidas
              </button>
            </>
          ) : filter === "ocultas" ? (
            "No hay partidas ocultas."
          ) : (
            "Todavía no hay partidas guardadas."
          )
        }
      >
        {GROUPS.map(({ turn, title, detail }) => {
          const group = games.filter((game) => turnOf(game) === turn);
          if (group.length === 0) return null;
          // En la demostración, las que siguen en el ranking llegan sin datos:
          // se resumen en una línea en vez de repetir filas idénticas.
          const shown = group.filter((game) => game.id);
          const withheld = group.length - shown.length;
          return (
            <section className={`turn turn-${turn}`} key={turn}>
              <h2>{title}</h2>
              <p>{detail}</p>
              {shown.length > 0 && (
                <ul className="records">
                  {shown.map((game) => (
                    <GameRow
                      key={game.id}
                      game={game}
                      readOnly={readOnly}
                      ask={ask}
                      onWatch={onWatch}
                    />
                  ))}
                </ul>
              )}
              {withheld > 0 && (
                <p className="withheld">
                  <strong>{withheld}</strong>{" "}
                  {withheld === 1
                    ? "partida sigue en el ranking: sus datos están reservados en la demostración."
                    : "partidas siguen en el ranking: sus datos están reservados en la demostración."}
                </p>
              )}
            </section>
          );
        })}
        <Pages page={page} pages={list.data?.pages ?? 1} onPage={setPage} />
      </Result>
    </section>
  );
}

function GameRow({
  game,
  readOnly,
  ask,
  onWatch,
}: {
  game: AdminGame;
  readOnly: boolean;
  ask: (pending: Pending) => void;
  onWatch: (id: string) => Promise<void>;
}) {
  return (
    <li>
      <strong>{game.score ?? "–"}</strong>
      <div>
        <b>{game.player.name}</b>
        {game.player.alias && game.player.alias !== game.player.name
          ? ` (se ve como ${game.player.alias})`
          : ""}
        <small>
          {game.mode && game.createdAt ? (
            <>
              {MODE_LABEL[game.mode]}
              {game.daily && ", desafío diario"}, {game.ticks} pasos,{" "}
              {when(game.createdAt)}
            </>
          ) : (
            "Sigue en el ranking"
          )}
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
          disabled={!game.id}
          onClick={() => game.id && void onWatch(game.id)}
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
          {list.data?.players.map((player, index) => {
            const path = `/admin/players/${player.id}`;
            return (
              <li key={player.id ?? index}>
                <strong>{player.best ?? "–"}</strong>
                <div>
                  <b>{player.name}</b>
                  {player.createdAt && (
                    <small>
                      {player.played === 1
                        ? "1 partida"
                        : `${player.played} partidas`}
                      , cuenta creada el {when(player.createdAt)}
                    </small>
                  )}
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
      <ul className="history notebook">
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
  empty: ReactNode;
  children: ReactNode;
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
