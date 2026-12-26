import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  ApiError,
  call,
  clearPanel,
  errorText,
  GameSummary,
  json,
  Level,
  LEVELS,
  readPanel,
  savePanel,
} from "./api";
import { Retrato } from "./Objetos";
import { avanzar, OBSERVADOR, pasoActual } from "./pasos";
import { guiaObservador, Papel, Recado, useGuia, verGuia } from "./Recado";

type Role = "admin" | "observador";
type Session = { token: string; role: Role };
type Summary = {
  admin_enabled: boolean;
  games: number;
  closed: number;
  solved: number;
  users: number;
  by_difficulty: {
    difficulty: Level;
    games: number;
    closed: number;
    solved: number;
    avg: number | null;
  }[];
};
type Row = GameSummary & { owner: string; created_at: string | null };
type Detail = Row & {
  culprit: string | null;
  accused: string | null;
  asked: { suspect: string; topic: string | null; clue: boolean }[];
};
type Theme = {
  slug: string;
  title: string;
  victim: string;
  scene: string;
  summary: string;
  motive: string;
  object: string;
  active: boolean;
};
type User = { id: number; username: string; games: number };
type Ctx = { s: Session; fail: (e: unknown) => string };

const PIES: Record<string, string> = {
  resumen: "Cómo va el turno",
  partidas: "Quién ha jugado",
  expedientes: "Las historias del hotel",
  cuentas: "Quién tiene cuenta",
};
const TOPICS: Record<string, string> = {
  coartada: "dónde estaba",
  testigo: "qué vio",
  victima: "la víctima",
  tarjeta: "su tarjeta",
  mano: "su mano",
  calzado: "sus zapatos",
};
const date = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("es-CL", {
        dateStyle: "medium",
        timeStyle: "short",
        hour12: false,
      })
    : "Antes de registrar fechas";

function stored(): Session | null {
  try {
    return JSON.parse(readPanel() || "null");
  } catch {
    return null;
  }
}

export default function Admin() {
  const [s, setS] = useState<Session | null>(stored);
  const [tab, setTab] = useState("resumen");
  const [notice, setNotice] = useState("");
  const close = useCallback((message = "") => {
    clearPanel();
    setS(null);
    setTab("resumen");
    setNotice(message);
  }, []);
  const fail = useCallback(
    (e: unknown) => {
      if (e instanceof ApiError && e.status === 401) {
        close("La sesión del panel venció. Vuelve a entrar.");
        return "";
      }
      return errorText(e);
    },
    [close],
  );
  const { observador: guia } = useGuia();
  const guided = s?.role === "observador" && guia.estado === "activa";
  const step = pasoActual(OBSERVADOR, guia.hechos);
  const mark = useCallback((id: string) => {
    const { estado, hechos } = verGuia().observador;
    if (estado !== "activa") return;
    const now = avanzar(OBSERVADOR, hechos, id);
    if (now === hechos) return;
    guiaObservador({ hechos: now });
  }, []);
  const begin = () => {
    guiaObservador({
      estado: "activa",
      ...(step === OBSERVADOR.length && { hechos: [] }),
    });
    if (step === OBSERVADOR.length || step === 0) setTab("resumen");
  };
  if (!s)
    return (
      <Entrada
        notice={notice}
        open={(x) => {
          savePanel(x);
          setNotice("");
          setS(x);
        }}
      />
    );
  const tabs = {
    resumen: "Resumen",
    partidas: "Partidas",
    expedientes: "Expedientes",
    ...(s.role === "admin" ? { cuentas: "Cuentas" } : {}),
  };
  return (
    <section className="panel" data-paso={guided ? OBSERVADOR[step]?.id : undefined}>
      <div className="titular">
        <h1>Libro del turno</h1>
        <div>
          {s.role === "observador" && (
            <button className="enlace" onClick={begin}>
              Guía
            </button>
          )}
          <button className="enlace" onClick={() => close()}>
            Cerrar el panel
          </button>
        </div>
      </div>
      {s.role === "observador" && (
        <p className="permiso">
          Lees como observador: las partidas son de otras personas y no puedes cambiarlas.
          Los nombres de las cuentas y las soluciones de casos abiertos están ocultos.
        </p>
      )}
      {s.role === "observador" && !guia.estado && (
        <Papel titulo="¿Te muestro el libro?">
          <p>
            Son cinco pasos: cómo va el turno, qué partidas hay, qué se preguntó en una y
            de dónde salen las historias.
          </p>
          <div className="recado-botones">
            <button onClick={begin}>Empezar la guía</button>
            <button
              className="recado-cerrar"
              onClick={() => guiaObservador({ estado: "pausada" })}
            >
              Ahora no
            </button>
          </div>
        </Papel>
      )}
      {guided && step < OBSERVADOR.length && (
        <Recado
          pasos={OBSERVADOR}
          indice={step}
          listo={() => mark(OBSERVADOR[step].id)}
          cerrar={() => guiaObservador({ estado: "pausada" })}
        />
      )}
      {guided && step === OBSERVADOR.length && (
        <Papel titulo="Ya conoces el libro">
          <p>
            Viste lo mismo que quien administra, sin los botones para borrar partidas ni
            escribir expedientes.
          </p>
          <div className="recado-botones">
            <button onClick={() => guiaObservador({ estado: "lista" })}>
              Terminar la guía
            </button>
          </div>
        </Papel>
      )}
      <p role="status" className="oculto">
        {guided &&
          OBSERVADOR[step] &&
          `Guía, paso ${step + 1} de ${OBSERVADOR.length}: ${OBSERVADOR[step].titulo}`}
      </p>
      <div className="pestanas" role="group" aria-label="Secciones del panel">
        {Object.entries(tabs).map(([k, v]) => (
          <button
            key={k}
            data-pestana={k}
            aria-pressed={tab === k}
            onClick={() => {
              setTab(k);
              mark(k);
            }}
          >
            {v}
          </button>
        ))}
      </div>
      <div className="libro">
        <h2>{PIES[tab]}</h2>
        {tab === "resumen" && <Resumen s={s} fail={fail} />}
        {tab === "partidas" && <Partidas s={s} fail={fail} mark={mark} />}
        {tab === "expedientes" && <Expedientes s={s} fail={fail} />}
        {tab === "cuentas" && <Cuentas s={s} fail={fail} />}
      </div>
    </section>
  );
}

function Entrada(props: { notice: string; open: (s: Session) => void }) {
  const [key, setKey] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function enter(path: string, body?: object) {
    setBusy(true);
    setError("");
    try {
      props.open(await json<Session>(path, "", "POST", body));
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }
  return (
    <section className="hoja angosta conserje">
      <Retrato nombre="Samuel Ibáñez" />
      <h1>Libro del turno</h1>
      <p>
        Aquí se administra el hotel: se revisan las partidas y se escriben los
        expedientes. Como observador puedes leerlo sin clave, pero no modificarlo.
      </p>
      {(error || props.notice) && (
        <p className="error" role="alert">
          {error || props.notice}
        </p>
      )}
      <button className="boton" disabled={busy} onClick={() => enter("/admin/demo")}>
        Entrar como observador
      </button>
      <details>
        <summary>Tengo la clave de administración</summary>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void enter("/admin/session", { key });
          }}
        >
          <label>
            Clave
            <input
              type="password"
              required
              autoComplete="off"
              value={key}
              onChange={(e) => setKey(e.target.value)}
            />
          </label>
          <button className="boton suave" disabled={busy}>
            Entrar con clave
          </button>
        </form>
      </details>
    </section>
  );
}

/** Carga datos del panel y conserva lo anterior mientras llega lo nuevo. */
function useData<T>(path: string, { s, fail }: Ctx) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let current = true;
    json<T>(path, s.token)
      .then((d) => current && (setData(d), setError("")))
      .catch((e) => current && setError(fail(e)));
    return () => {
      current = false;
    };
  }, [path, s.token, fail, turn]);
  return { data, error, setError, reload: () => setTurn((x) => x + 1) };
}

const Estado = ({ error }: { error: string }) =>
  error ? (
    <p className="error" role="alert">
      {error}
    </p>
  ) : (
    <p role="status">Cargando…</p>
  );

function Resumen(ctx: Ctx) {
  const { data: d, error } = useData<Summary>("/admin/summary", ctx);
  if (!d) return <Estado error={error} />;
  const percent = (a: number, b: number) =>
    b ? `${Math.round((a / b) * 100)} %` : "Sin datos";
  return (
    <>
      <p className="bajada">
        {d.games === 0
          ? "Nadie ha abierto un caso todavía."
          : `Se han abierto ${d.games} casos: ${d.closed} están cerrados y ${d.solved} se resolvieron. Hay ${d.users} cuentas registradas.`}
      </p>
      <table className="datos">
        <thead>
          <tr>
            <th scope="col">Dificultad</th>
            <th scope="col">Abiertos</th>
            <th scope="col">Cerrados</th>
            <th scope="col">Aciertos</th>
            <th scope="col">Preguntas por caso</th>
          </tr>
        </thead>
        <tbody>
          {d.by_difficulty.map((r) => (
            <tr key={r.difficulty}>
              <th scope="row">{LEVELS[r.difficulty]}</th>
              <td data-label="Abiertos">{r.games - r.closed}</td>
              <td data-label="Cerrados">{r.closed}</td>
              <td data-label="Aciertos">
                {percent(r.solved, r.closed)}
                {r.closed > 0 && (
                  <progress max={r.closed} value={r.solved} aria-hidden="true" />
                )}
              </td>
              <td data-label="Preguntas por caso">
                {r.avg?.toLocaleString("es-CL") ?? "Sin datos"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {ctx.s.role === "observador" && !d.admin_enabled && (
        <p className="ayuda">
          Este servidor no tiene clave de administración configurada.
        </p>
      )}
    </>
  );
}

function Partidas(ctx: Ctx & { mark: (id: string) => void }) {
  const { s, fail, mark } = ctx;
  const [status, setStatus] = useState("");
  const [level, setLevel] = useState("");
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [done, setDone] = useState("");
  const query = new URLSearchParams({
    page: String(page),
    ...(status && { status }),
    ...(level && { difficulty: level }),
  });
  const { data, error, setError, reload } = useData<{
    total: number;
    page_size: number;
    items: Row[];
  }>(`/admin/games?${query}`, ctx);

  async function open(id: number) {
    setError("");
    try {
      setDetail(await json<Detail>(`/admin/games/${id}`, s.token));
      mark("detalle");
    } catch (e) {
      setError(fail(e));
    }
  }
  async function remove(id: number) {
    if (!confirm(`¿Borrar la partida ${id}? No se puede deshacer.`)) return;
    try {
      await call(`/admin/games/${id}`, s.token, "DELETE");
      setDetail(null);
      setDone(`Partida ${id} borrada.`);
      reload();
    } catch (e) {
      setError(fail(e));
    }
  }
  async function purge() {
    if (
      !confirm(
        "¿Borrar las partidas de invitados con más de 30 días? No se puede deshacer.",
      )
    )
      return;
    try {
      const { deleted } = await json<{ deleted: number }>(
        "/admin/purge",
        s.token,
        "POST",
        { days: 30 },
      );
      setDone(
        deleted === 0
          ? "No había partidas de invitados con más de 30 días."
          : `Partidas de invitados borradas: ${deleted}.`,
      );
      setPage(1);
      reload();
    } catch (e) {
      setError(fail(e));
    }
  }
  const pages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;
  return (
    <>
      <div className="filtros">
        <label>
          Estado
          <select
            id="filtro-estado"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              if (e.target.value === "cerrados") mark("filtro");
              setPage(1);
            }}
          >
            <option value="">Todas</option>
            <option value="abiertos">Abiertas</option>
            <option value="cerrados">Cerradas</option>
          </select>
        </label>
        <label>
          Dificultad
          <select
            value={level}
            onChange={(e) => {
              setLevel(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Todas</option>
            {Object.entries(LEVELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <p role="status">{done}</p>
      {detail && (
        <section className="detalle" aria-label={`Partida ${detail.id}`}>
          <h3>
            Partida {detail.id}: {detail.title}
          </h3>
          <p>
            {detail.owner}. {date(detail.created_at)}.{" "}
            {detail.culprit
              ? `Quien lo hizo: ${detail.culprit}.`
              : detail.finished
                ? ""
                : "La solución se verá cuando el caso se cierre."}{" "}
            {detail.accused && `Acusó a ${detail.accused}.`}
          </p>
          {detail.asked.length === 0 ? (
            <p>Todavía no hace preguntas.</p>
          ) : (
            <ol>
              {detail.asked.map((a, i) => (
                <li key={i}>
                  A {a.suspect}
                  {a.topic && `, por ${TOPICS[a.topic]}`}
                  {a.clue && ", mostrando una prueba"}
                </li>
              ))}
            </ol>
          )}
          <div className="fila">
            <button className="boton suave" onClick={() => setDetail(null)}>
              Cerrar detalle
            </button>
            {s.role === "admin" && (
              <button className="boton acusar" onClick={() => remove(detail.id)}>
                Borrar partida
              </button>
            )}
          </div>
        </section>
      )}
      {!data ? (
        !error && <Estado error="" />
      ) : data.items.length === 0 ? (
        <p>No hay partidas con esos filtros.</p>
      ) : (
        <table className="datos">
          <thead>
            <tr>
              <th scope="col">Partida</th>
              <th scope="col">Jugador</th>
              <th scope="col">Dificultad</th>
              <th scope="col">Preguntas</th>
              <th scope="col">Resultado</th>
              <th scope="col">Inicio</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((g) => (
              <tr key={g.id}>
                <th scope="row">
                  <button className="enlace" onClick={() => open(g.id)}>
                    {g.id}. {g.title}
                  </button>
                </th>
                <td data-label="Jugador">{g.owner}</td>
                <td data-label="Dificultad">{LEVELS[g.difficulty]}</td>
                <td data-label="Preguntas">{g.questions}</td>
                <td data-label="Resultado">
                  {!g.finished
                    ? "Abierta"
                    : g.score
                      ? `${g.score} puntos`
                      : "No resuelta"}
                </td>
                <td data-label="Inicio">{date(g.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="fila paginas">
        <button
          className="boton suave"
          disabled={page <= 1}
          onClick={() => setPage(page - 1)}
        >
          Más recientes
        </button>
        <span>
          Página {page} de {pages}
        </span>
        <button
          className="boton suave"
          disabled={page >= pages}
          onClick={() => setPage(page + 1)}
        >
          Más antiguas
        </button>
      </div>
      {s.role === "admin" && (
        <button className="enlace" onClick={purge}>
          Borrar partidas de invitados con más de 30 días
        </button>
      )}
    </>
  );
}

const FIELDS: {
  key: keyof Omit<Theme, "active">;
  label: string;
  help: string;
  long?: boolean;
  min: number;
  max: number;
}[] = [
  {
    key: "slug",
    label: "Identificador",
    help: "Minúsculas y números, sin espacios. No se puede cambiar después.",
    min: 3,
    max: 40,
  },
  { key: "title", label: "Título", help: "", min: 3, max: 80 },
  { key: "victim", label: "Víctima", help: "Nombre y apellido.", min: 3, max: 60 },
  {
    key: "scene",
    label: "Lugar del crimen",
    help: "Con artículo: «la biblioteca del Hotel Ónix».",
    min: 3,
    max: 80,
  },
  {
    key: "object",
    label: "Objeto que falta",
    help: "Con artículo: «el informe de la auditoría».",
    min: 3,
    max: 80,
  },
  {
    key: "summary",
    label: "Resumen",
    help: "Lo primero que lee quien juega. No reveles el motivo.",
    long: true,
    min: 20,
    max: 400,
  },
  {
    key: "motive",
    label: "Motivo",
    help: "Se muestra al cerrar el caso. Sin punto final.",
    long: true,
    min: 10,
    max: 200,
  },
];
const BLANK: Theme = {
  slug: "",
  title: "",
  victim: "",
  scene: "",
  object: "",
  summary: "",
  motive: "",
  active: true,
};

function Expedientes(ctx: Ctx) {
  const { s, fail } = ctx;
  const { data, error, setError, reload } = useData<Theme[]>("/admin/cases", ctx);
  const [edit, setEdit] = useState<Theme | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  const can = s.role === "admin";

  async function act(message: string, fn: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    setDone("");
    try {
      await fn();
      setDone(message);
      setEdit(null);
      reload();
    } catch (e) {
      setError(fail(e));
    } finally {
      setBusy(false);
    }
  }
  function save(e: FormEvent) {
    e.preventDefault();
    const { active: _, ...body } = edit!;
    void act("Expediente guardado. Se usará en las partidas nuevas.", () =>
      isNew
        ? call("/admin/cases", s.token, "POST", body)
        : call(`/admin/cases/${body.slug}`, s.token, "PUT", body),
    );
  }
  const start = (t: Theme, fresh: boolean) => {
    setEdit(t);
    setIsNew(fresh);
    setError("");
    setDone("");
  };
  const alert_ = error && (
    <p className="error" role="alert">
      {error}
    </p>
  );
  if (edit)
    return (
      <form onSubmit={save} className="formulario">
        <h3>{isNew ? "Expediente nuevo" : `Editar «${edit.title}»`}</h3>
        <p className="ayuda">
          El juego reparte personas, pruebas y coartadas. Las partidas ya abiertas no
          cambian.
        </p>
        {FIELDS.map((f) => {
          const common = {
            required: true,
            minLength: f.min,
            maxLength: f.max,
            value: edit[f.key],
            "aria-describedby": f.help ? `ayuda-${f.key}` : undefined,
            onChange: (e: { target: { value: string } }) =>
              setEdit({ ...edit, [f.key]: e.target.value }),
          };
          return (
            <label key={f.key}>
              {f.label}
              {f.long ? (
                <textarea rows={3} {...common} />
              ) : (
                <input
                  {...common}
                  {...(f.key === "slug" && {
                    pattern: "[a-z0-9_]+",
                    title: "Minúsculas sin tilde, números o guion bajo",
                    readOnly: !isNew,
                  })}
                />
              )}
              {f.help && (
                <span className="ayuda" id={`ayuda-${f.key}`}>
                  {f.help}
                </span>
              )}
            </label>
          );
        })}
        {alert_}
        <div className="fila">
          <button className="boton" disabled={busy}>
            Guardar expediente
          </button>
          <button type="button" className="boton suave" onClick={() => setEdit(null)}>
            Descartar cambios
          </button>
        </div>
      </form>
    );
  if (!data) return <Estado error={error} />;
  return (
    <>
      {alert_}
      <p role="status">{done}</p>
      {can && (
        <button className="boton" onClick={() => start(BLANK, true)}>
          Escribir un expediente
        </button>
      )}
      <ul className="expedientes">
        {data.map((t) => (
          <li key={t.slug}>
            <h3>
              {t.title}
              {!t.active && <span className="sello">Retirado</span>}
            </h3>
            <p>{t.summary}</p>
            <p className="ayuda">
              Víctima: {t.victim}. Lugar: {t.scene}. Falta: {t.object}.
            </p>
            {can && (
              <div className="fila">
                <button className="enlace" onClick={() => start(t, false)}>
                  Editar
                </button>
                <button
                  className="enlace"
                  disabled={busy}
                  onClick={() =>
                    act(
                      t.active ? "Expediente retirado." : "Expediente disponible.",
                      () =>
                        call(`/admin/cases/${t.slug}/active`, s.token, "PUT", {
                          active: !t.active,
                        }),
                    )
                  }
                >
                  {t.active ? "Retirar" : "Volver a ofrecer"}
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

function Cuentas(ctx: Ctx) {
  const { data, error, setError, reload } = useData<User[]>("/admin/users", ctx);
  const [done, setDone] = useState("");
  async function remove(u: User) {
    if (
      !confirm(
        `¿Borrar la cuenta ${u.username} y sus ${u.games} partidas? No se puede deshacer.`,
      )
    )
      return;
    try {
      await call(`/admin/users/${u.id}`, ctx.s.token, "DELETE");
      setDone(`Cuenta ${u.username} borrada.`);
      reload();
    } catch (e) {
      setError(ctx.fail(e));
    }
  }
  if (!data) return <Estado error={error} />;
  return (
    <>
      {error && <Estado error={error} />}
      <p role="status">{done}</p>
      {data.length === 0 ? (
        <p>Nadie ha creado una cuenta todavía.</p>
      ) : (
        <table className="datos">
          <thead>
            <tr>
              <th scope="col">Cuenta</th>
              <th scope="col">Partidas</th>
              <th scope="col">Acción</th>
            </tr>
          </thead>
          <tbody>
            {data.map((u) => (
              <tr key={u.id}>
                <th scope="row">{u.username}</th>
                <td data-label="Partidas">{u.games}</td>
                <td data-label="Acción">
                  <button className="enlace" onClick={() => remove(u)}>
                    Borrar cuenta
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
