import { useEffect, useRef, useState } from "react";
import {
  CalendarDays,
  CircleHelp,
  Columns3,
  History,
  LogOut,
  Moon,
  Pencil,
  Plus,
  Search,
  Sun,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { AccountDialog, TemporaryPassword } from "./Account.jsx";
import { Admin } from "./Admin.jsx";
import { api } from "./api.js";
import { AuthPage } from "./AuthPage.jsx";
import { BoardColumns, WipDialog, filterCards, moveCard } from "./Board.jsx";
import { BoardActivity, CardActivity, CardDialog } from "./CardDialog.jsx";
import { ControlCenter } from "./ControlCenter.jsx";
import { Bandeja, BotonGuia, useGuia } from "./guia.jsx";
import { ContextoGuia } from "./guia-contexto.js";
import { useLiveRefresh } from "./live.js";
import { Members } from "./Members.jsx";
import { BarraDemo } from "./perfiles.jsx";
import { Portada } from "./Portada.jsx";
import { TaskCalendar } from "./TaskCalendar.jsx";
import {
  Avatar,
  ConfirmButton,
  EnlacePortafolio,
  Logo,
  Modal,
  dueState,
  plural,
  priorities,
  roles,
} from "./ui.jsx";

export { AuthPage, BoardActivity, CardActivity, filterCards };

const invitationInHash = () =>
  new URLSearchParams(window.location.hash.slice(1)).get("invitation");
const noFilters = { search: "", priority: "", assignee: "" };

// La vista vive en la dirección: «atrás» funciona y un enlace abre lo mismo.
export function parseRoute(hash) {
  const [name, id, , card] = hash.replace(/^#\/?/, "").split("/");
  if (name === "tablero" && id) return { name: "board", id, card };
  if (name === "administracion") return { name: "admin" };
  if (name === "ingresar") return { name: "login" };
  if (name === "registro") return { name: "register" };
  return { name: "control" };
}
const boardPath = (id, card) =>
  `#/tablero/${id}${card ? `/tarjeta/${card}` : ""}`;
const go = (path) => {
  if (window.location.hash !== path) window.location.hash = path;
};
const replace = (path) => {
  history.replaceState(null, "", path);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
};

function BoardForm({ board, close, submit, remove, busy, error }) {
  return (
    <Modal
      title={board ? "Editar tablero" : "Crear tablero"}
      close={close}
      error={error}
      guard
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit(Object.fromEntries(new FormData(event.currentTarget)));
        }}
      >
        <label>
          Nombre del tablero
          <input
            name="title"
            defaultValue={board?.title || ""}
            placeholder="Lanzamiento de producto"
            required
            pattern=".*\S.*"
            title="Ponle un nombre al tablero."
            maxLength={100}
          />
        </label>
        <div className="field">
          <label>
            Objetivo
            <textarea
              name="objective"
              defaultValue={board?.objective || ""}
              placeholder="Cerrar las incidencias críticas antes de publicar."
              maxLength={280}
              rows={3}
              aria-describedby="objective-hint"
            />
          </label>
          <span className="hint" id="objective-hint">
            Opcional. Aparece bajo el nombre para que todos sepan qué buscan.
          </span>
        </div>
        <div className="modal-actions">
          {board && (
            <ConfirmButton
              label="Eliminar"
              question="Se borrará el tablero con todas sus tarjetas y su historial, para todas sus personas."
              confirm="Eliminar tablero"
              action={remove}
              disabled={busy}
            />
          )}
          <button className="button primary" disabled={busy}>
            {board ? "Guardar cambios" : "Crear tablero"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function Help({ close, demo }) {
  return (
    <Modal title="Cómo usar TaskFlow" close={close}>
      <dl className="help">
        <div>
          <dt>Mover una tarjeta</dt>
          <dd>
            Arrástrala desde los puntos de su esquina, usa la flecha para
            pasarla a la columna siguiente o ábrela y cambia la columna.
          </dd>
        </div>
        <div>
          <dt>Con teclado</dt>
          <dd>
            Enfoca los puntos, presiona espacio para tomarla, muévela con las
            flechas y suéltala con espacio. Escape cancela.
          </dd>
        </div>
        <div>
          <dt>Fecha límite y plazo de atención</dt>
          <dd>
            La fecha límite es el día de entrega. El plazo de atención cuenta
            horas corridas desde que se creó la tarjeta y avisa en La semana si
            nadie la terminó a tiempo.
          </dd>
        </div>
        <div>
          <dt>Quién puede hacer qué</dt>
          <dd>
            El dueño administra el tablero y sus personas. Un editor trabaja con
            las tarjetas. Un lector solo consulta.
          </dd>
        </div>
        <div>
          <dt>Trabajo en equipo</dt>
          <dd>
            Los cambios de otras personas aparecen solos cada ocho segundos.
          </dd>
        </div>
        <div>
          <dt>Límite de una columna</dt>
          <dd>
            Cada espacio punteado es una tarjeta más que cabe. Sin espacios, hay
            que terminar o mover una antes de sumar otra.
          </dd>
        </div>
        {demo && (
          <div>
            <dt>Esta demostración</dt>
            <dd>
              Es una copia privada con datos ficticios. Nadie más la ve y se
              borra a las 24 horas. El botón «Guía», arriba, repite el recorrido
              paso a paso.
            </dd>
          </div>
        )}
      </dl>
    </Modal>
  );
}

function useTheme() {
  const [theme, setTheme] = useState(() => {
    const saved = localStorage.getItem("taskflow-theme");
    if (saved) return saved;
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  return [
    theme,
    () => {
      const next = theme === "light" ? "dark" : "light";
      localStorage.setItem("taskflow-theme", next);
      setTheme(next);
    },
  ];
}

export function App() {
  const [user, setUser] = useState(null);
  const [starting, setStarting] = useState(true);
  const [route, setRoute] = useState(() => parseRoute(window.location.hash));
  const [pending, setPending] = useState(invitationInHash);
  const [boards, setBoards] = useState(null);
  const [revision, setRevision] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [board, setBoard] = useState(null);
  const [error, setError] = useState("");
  const [connection, setConnection] = useState("");
  const [notice, setNotice] = useState("");
  const [filters, setFilters] = useState(noFilters);
  const [view, setView] = useState("board");
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(false);
  const [theme, toggleTheme] = useTheme();
  const main = useRef(null);
  const guia = useGuia(user);
  const [enDialogo, setEnDialogo] = useState(null);
  const selected = route.name === "board" ? route.id : "";

  function clear() {
    api.forget();
    setUser(null);
    setBoards(null);
    setBoard(null);
    setDialog(null);
    setError("");
    setConnection("");
    setNotice("");
  }

  useEffect(() => {
    api.onExpired = (message) => {
      clear();
      setNotice(message);
      replace("#/ingresar");
    };
    const onHash = () => {
      const token = invitationInHash();
      if (token) window.location.reload();
      else setRoute(parseRoute(window.location.hash));
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  async function loadBoards() {
    const list = await api.request("/boards");
    setBoards(list);
    return list;
  }

  async function enter(person) {
    setNotice("");
    setError("");
    if (person.mustChangePassword) {
      setUser(person);
      return;
    }
    let target = ["login", "register"].includes(
      parseRoute(window.location.hash).name,
    )
      ? "#/"
      : window.location.hash || "#/";
    let problem = "";
    if (pending) {
      target = "#/";
      try {
        const result = await api.request("/invitations/accept", {
          method: "POST",
          body: { token: pending },
        });
        target = boardPath(result.boardId);
        setPending(null);
      } catch (error) {
        problem = error.message;
        // Con otro correo la invitación sigue vigente: se reintenta al reingresar.
        if (error.status !== 403) setPending(null);
      }
    }
    await loadBoards();
    replace(target);
    setUser(person);
    setError(problem);
  }

  const demo = async (role) => {
    await enter(await api.signIn("demo", { role }));
    if (role === "ADMIN") go("#/administracion");
  };

  const changeRole = (role) =>
    perform(async () => {
      setUser(
        await api.request("/account/demo-role", {
          method: "POST",
          body: { role },
        }),
      );
      go(role === "ADMIN" ? "#/administracion" : "#/");
    });

  useEffect(() => {
    api
      .refresh()
      .then(enter)
      .catch(() => {})
      .finally(() => setStarting(false));
  }, []);

  useEffect(() => {
    setBoard(null);
    setFilters(noFilters);
    setError("");
  }, [selected]);

  useEffect(() => {
    if (!notice || !user) return;
    const timer = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(timer);
  }, [notice, user]);

  // Un enlace a una tarjeta la abre cuando su tablero termina de cargar.
  useEffect(() => {
    if (!board || !route.card || board.id !== route.id) return;
    const card = board.columns
      .flatMap((column) => column.cards)
      .find(({ id }) => id === route.card);
    if (card) setDialog({ type: "card", card });
    else setError("Esa tarjeta ya no está en el tablero.");
    replace(boardPath(route.id));
  }, [board, route]);

  const titles = {
    control: "La semana",
    admin: "Administración",
    board: board?.title ?? "Tablero",
  };
  const heading = titles[route.name];
  useEffect(() => {
    document.title =
      user && heading
        ? `${heading} · TaskFlow`
        : "TaskFlow · Tableros de equipo";
  }, [user, heading]);
  useEffect(() => {
    if (!user) return;
    window.scrollTo?.(0, 0);
    document
      .querySelector(".pestanas [aria-current]")
      ?.scrollIntoView?.({ block: "nearest", inline: "center" });
  }, [user?.id, route.name, selected]);

  // Lo que la guía necesita saber: qué pantalla y qué tarjeta se abrieron.
  useEffect(() => {
    if (user && route.name === "control") guia.anotar("semana");
  }, [user?.id, route.name, guia.indice]);
  useEffect(() => {
    if (dialog?.type !== "card" || !dialog.card || !board) return;
    const { id, dueAt, columnId } = dialog.card;
    if (
      dueAt &&
      columnId !== board.columns.at(-1).id &&
      dueState(dueAt).tone === "late"
    )
      guia.anotar("abre-atrasada", { tarjeta: id });
  }, [dialog]);
  const anotarColumna = (columnId) => {
    const position = board.columns.findIndex(({ id }) => id === columnId);
    if (position === 1) guia.anotar("empieza");
    if (position === 2) guia.anotar("termina");
  };

  useLiveRefresh(
    Boolean(user && !user.mustChangePassword && !busy && !dialog && !dragging),
    async (signal) => {
      try {
        const list = await api.request("/boards", { signal });
        if (signal.aborted) return;
        setBoards(list);
        if (selected) {
          const updated = await api.request(`/boards/${selected}`, { signal });
          if (signal.aborted) return;
          setBoard(updated);
        }
        setConnection("");
      } catch (error) {
        if (signal.aborted) return;
        if (selected && (error.status === 404 || error.status === 400)) {
          replace("#/");
          // Después del cambio de vista, que limpia los avisos anteriores.
          setTimeout(() =>
            setError(
              "Ese tablero ya no existe o dejaste de tener acceso. Si crees que es un error, habla con su dueño.",
            ),
          );
        } else if (error.code !== "EXPIRED") setConnection(error.message);
      }
    },
    [user?.id, selected],
  );

  async function perform(action, success) {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const result = await action();
      setRevision((previous) => previous + 1);
      if (success) setNotice(success);
      return result ?? true;
    } catch (error) {
      if (error.code !== "EXPIRED") setError(error.message);
      return undefined;
    } finally {
      setBusy(false);
    }
  }

  const reload = async () => setBoard(await api.request(`/boards/${selected}`));

  function move(cardId, columnId, beforeId = null) {
    const before = board;
    setBoard({
      ...board,
      columns: moveCard(board.columns, cardId, columnId, beforeId),
    });
    const destination = board.columns.find(({ id }) => id === columnId);
    const changesColumn = !destination.cards.some(({ id }) => id === cardId);
    void perform(
      async () => {
        try {
          await api.request(`/boards/${selected}/cards/${cardId}/move`, {
            method: "POST",
            body: { columnId, beforeId },
          });
        } catch (error) {
          setBoard(before);
          if (
            destination.wipLimit &&
            destination.cards.length >= destination.wipLimit
          )
            guia.anotar("limite");
          throw error;
        }
        if (changesColumn) anotarColumna(columnId);
        await reload();
      },
      changesColumn ? `Tarjeta movida a ${destination.title}.` : undefined,
    );
  }

  const logout = () =>
    perform(async () => {
      await api.logout();
      clear();
      replace("#/");
    });
  // Pasar de la demostración a una cuenta propia, sin perder el contexto.
  const register = () =>
    perform(async () => {
      await api.logout();
      clear();
      replace("#/registro");
    });
  const changePassword = (fields) =>
    perform(async () => {
      const temporary = user.mustChangePassword;
      const person = api.adopt(
        await api.request("/account/password", {
          method: "POST",
          body: fields,
        }),
      );
      if (temporary) await enter(person);
      else setUser(person);
    }, "Contraseña actualizada.");

  if (starting)
    return (
      <main className="center" aria-busy="true">
        <Logo />
        <p role="status">Abriendo tu espacio de trabajo…</p>
      </main>
    );
  if (!user) {
    if (!pending && !["login", "register"].includes(route.name))
      return (
        <Portada
          entrar={() => go("#/ingresar")}
          crear={() => go("#/registro")}
          ocupado={busy}
          error={error}
          invitado={() => perform(() => demo("USER"))}
          administrar={() => perform(() => demo("ADMIN"))}
        />
      );
    return (
      <AuthPage
        key={route.name}
        pendingInvitation={pending}
        initialMode={route.name === "register" ? "register" : "login"}
        notice={notice}
        onBack={
          pending
            ? undefined
            : () => {
                setNotice("");
                go("#/");
              }
        }
        demo={demo}
        signIn={async (method, fields) =>
          enter(await api.signIn(method, fields))
        }
      />
    );
  }
  if (user.mustChangePassword)
    return (
      <TemporaryPassword
        user={user}
        busy={busy}
        error={error}
        change={changePassword}
        logout={logout}
      />
    );

  const allCards = board?.columns.flatMap((column) => column.cards) ?? [];
  const done = board?.columns.at(-1)?.cards.length ?? 0;
  const progress = allCards.length
    ? Math.round((done * 100) / allCards.length)
    : 0;
  const editable = Boolean(board && board.role !== "VIEWER" && !user.readOnly);
  const filtering = Object.values(filters).some((value) => value.trim());
  const matching = filterCards(
    allCards,
    filters.search,
    filters.priority,
    filters.assignee,
  );
  const closeDialog = () => {
    setError("");
    setDialog(null);
  };
  const openDialog = (next) => {
    setError("");
    setDialog(next);
  };
  const hours = user.expiresAt
    ? Math.max(1, Math.ceil((new Date(user.expiresAt) - Date.now()) / 3600000))
    : 0;
  const shared = { busy, error, close: closeDialog };

  return (
    <ContextoGuia.Provider value={{ anotar: guia.anotar, enDialogo }}>
      <div className="dashboard">
        <a
          className="skip"
          href="#contenido"
          onClick={(event) => {
            event.preventDefault();
            main.current?.focus();
          }}
        >
          Saltar al contenido
        </a>
        <header className="riel">
          <Logo />
          <nav className="pestanas" aria-label="Principal">
            <a
              href="#/"
              aria-current={route.name === "control" ? "page" : undefined}
            >
              La semana
            </a>
            <div className="nav-tableros" role="group" aria-label="Tableros">
              {boards?.map((item) => (
                <a
                  key={item.id}
                  href={boardPath(item.id)}
                  aria-current={item.id === selected ? "page" : undefined}
                >
                  {item.title}
                </a>
              ))}
              {!user.readOnly && (
                <button
                  type="button"
                  onClick={() => openDialog({ type: "board" })}
                >
                  <Plus size={17} aria-hidden="true" /> Crear tablero
                </button>
              )}
            </div>
            {user.admin && (
              <a
                href="#/administracion"
                aria-current={route.name === "admin" ? "page" : undefined}
              >
                Administración
              </a>
            )}
          </nav>
          <div className="riel-cuenta">
            <button
              type="button"
              className="profile"
              title="Mi cuenta"
              onClick={() => openDialog({ type: "account" })}
            >
              <Avatar name={user.name} />
              <span className="sr-only">Mi cuenta, </span>
              <span>{user.name}</span>
            </button>
            <button
              type="button"
              className="icon"
              aria-label={theme === "light" ? "Modo oscuro" : "Modo claro"}
              title={theme === "light" ? "Modo oscuro" : "Modo claro"}
              onClick={toggleTheme}
            >
              {theme === "light" ? <Moon size={18} /> : <Sun size={18} />}
            </button>
            <button
              type="button"
              className="icon"
              aria-label="Ayuda"
              title="Ayuda"
              onClick={() => openDialog({ type: "help" })}
            >
              <CircleHelp size={18} />
            </button>
            <button
              type="button"
              className="icon"
              aria-label="Cerrar sesión"
              title="Cerrar sesión"
              disabled={busy}
              onClick={logout}
            >
              <LogOut size={18} />
            </button>
          </div>
        </header>
        <main className="workspace" ref={main} tabIndex={-1}>
          {user.demo && user.readOnly && (
            <div className="demo-bar">
              <p>
                Cuenta compartida de demostración: puedes consultar, no cambiar.
              </p>
              <button type="button" className="link" onClick={register}>
                Crear una cuenta
              </button>
            </div>
          )}
          {user.demo && !user.readOnly && (
            <BarraDemo
              admin={user.admin}
              visitante={user.email.startsWith("invitado-")}
              horas={plural(hours, "hora", "horas")}
              ocupado={busy}
              cambiar={changeRole}
              registrar={register}
            >
              <BotonGuia guia={guia} />
            </BarraDemo>
          )}
          {connection && (
            <p className="alert" role="alert">
              {connection}
            </p>
          )}
          {error && !dialog && (
            <div className="alert error-bar" role="alert">
              <span>{error}</span>
              <button
                type="button"
                className="icon"
                aria-label="Cerrar aviso"
                onClick={() => setError("")}
              >
                <X size={16} />
              </button>
            </div>
          )}
          {route.name === "admin" && user.admin ? (
            <Admin api={api} user={user} />
          ) : route.name === "admin" ? (
            <section className="empty-board">
              <h1>Sección para administradores</h1>
              <p>Tu cuenta no administra TaskFlow. Tus tableros siguen aquí.</p>
              <a className="button primary" href="#/">
                Ir a La semana
              </a>
            </section>
          ) : route.name !== "board" ? (
            <ControlCenter
              api={api}
              revision={revision}
              readOnly={user.readOnly}
              openBoard={(id, card) => go(boardPath(id, card))}
              createBoard={() => openDialog({ type: "board" })}
            />
          ) : board ? (
            <>
              <header className="page-head">
                <div>
                  <h1>{board.title}</h1>
                  {board.objective && <p>{board.objective}</p>}
                </div>
                <div className="header-actions">
                  {editable && (
                    <button
                      type="button"
                      className="button primary"
                      disabled={busy}
                      onClick={() =>
                        openDialog({
                          type: "card",
                          columnId: board.columns[0].id,
                        })
                      }
                    >
                      <Plus size={18} /> Nueva tarjeta
                    </button>
                  )}
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => openDialog({ type: "members" })}
                  >
                    {board.role === "OWNER" && !user.demo ? (
                      <UserPlus size={17} />
                    ) : (
                      <Users size={17} />
                    )}{" "}
                    {board.role === "OWNER" && !user.demo
                      ? "Invitar"
                      : "Personas"}
                  </button>
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => openDialog({ type: "activity" })}
                  >
                    <History size={17} /> Actividad
                  </button>
                  {board.role === "OWNER" && (
                    <button
                      type="button"
                      className="button secondary"
                      onClick={() => openDialog({ type: "board", board })}
                    >
                      <Pencil size={16} /> Editar
                      <span className="sr-only"> tablero</span>
                    </button>
                  )}
                </div>
              </header>
              <div className="board-status">
                <progress
                  aria-label="Avance del tablero"
                  value={progress}
                  max="100"
                />
                <p>
                  {allCards.length
                    ? `${done} de ${plural(allCards.length, "tarjeta terminada", "tarjetas terminadas")} (${progress} %)`
                    : "Sin tarjetas todavía"}
                  . Tu rol: {roles[board.role].toLowerCase()}.
                </p>
              </div>
              <div className="toolbar">
                <div
                  className="segmented"
                  role="group"
                  aria-label="Vista de tareas"
                >
                  <button
                    type="button"
                    aria-pressed={view === "board"}
                    onClick={() => setView("board")}
                  >
                    <Columns3 size={16} aria-hidden="true" /> Tablero
                  </button>
                  <button
                    type="button"
                    aria-pressed={view === "calendar"}
                    onClick={() => setView("calendar")}
                  >
                    <CalendarDays size={16} aria-hidden="true" /> Calendario
                  </button>
                </div>
                <label className="search">
                  <Search size={18} aria-hidden="true" />
                  <input
                    type="search"
                    aria-label="Buscar tarjetas"
                    placeholder="Buscar tarjetas"
                    value={filters.search}
                    onChange={(event) =>
                      setFilters({ ...filters, search: event.target.value })
                    }
                  />
                </label>
                <select
                  aria-label="Filtrar por prioridad"
                  value={filters.priority}
                  onChange={(event) =>
                    setFilters({ ...filters, priority: event.target.value })
                  }
                >
                  <option value="">Toda prioridad</option>
                  {Object.entries(priorities).map(([value, label]) => (
                    <option key={value} value={value}>
                      Prioridad {label.toLowerCase()}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filtrar por responsable"
                  value={filters.assignee}
                  onChange={(event) =>
                    setFilters({ ...filters, assignee: event.target.value })
                  }
                >
                  <option value="">Todas las personas</option>
                  <option value={user.id}>Mis tarjetas</option>
                  <option value="none">Sin responsable</option>
                  {board.members
                    .filter(({ id }) => id !== user.id)
                    .map(({ id, name }) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                </select>
                {filtering && (
                  <button
                    type="button"
                    className="link"
                    onClick={() => setFilters(noFilters)}
                  >
                    Quitar filtros
                  </button>
                )}
              </div>
              {filtering && (
                <p className="filter-note" role="status">
                  {plural(
                    matching.length,
                    "tarjeta coincide",
                    "tarjetas coinciden",
                  )}
                  {editable && view === "board"
                    ? ". Quita los filtros para arrastrar y reordenar."
                    : "."}
                </p>
              )}
              {view === "calendar" ? (
                <TaskCalendar
                  cards={matching}
                  closedColumn={board.columns.at(-1)?.id}
                  openCard={(card) => openDialog({ type: "card", card })}
                />
              ) : (
                <BoardColumns
                  board={board}
                  filters={filters}
                  editable={editable}
                  busy={busy}
                  move={move}
                  setDragging={setDragging}
                  newCard={(column) =>
                    openDialog({ type: "card", columnId: column.id })
                  }
                  editCard={(card) => openDialog({ type: "card", card })}
                  configureWip={(column) => openDialog({ type: "wip", column })}
                />
              )}
            </>
          ) : (
            !connection && (
              <p className="empty-board" role="status">
                Cargando tablero…
              </p>
            )
          )}
        </main>
        <footer className="pie-app">
          <EnlacePortafolio />
        </footer>
        <p className={`toast${notice ? " show" : ""}`} role="status">
          {notice}
        </p>
        {dialog?.type === "card" && board && (
          <CardDialog
            {...shared}
            boardId={selected}
            members={board.members}
            card={dialog.card}
            columnId={dialog.columnId}
            columns={board.columns}
            editable={editable}
            submit={(fields) => {
              if (dialog.card && !Object.keys(fields).length) {
                closeDialog();
                return undefined;
              }
              return perform(
                async () => {
                  await api.request(
                    `/boards/${selected}/cards${dialog.card ? `/${dialog.card.id}` : ""}`,
                    { method: dialog.card ? "PATCH" : "POST", body: fields },
                  );
                  if (dialog.card && fields.assigneeId) guia.anotar("asigna");
                  if (dialog.card && fields.columnId)
                    anotarColumna(fields.columnId);
                  await reload();
                  setDialog(null);
                },
                dialog.card ? "Cambios guardados." : "Tarjeta creada.",
              );
            }}
            remove={() =>
              perform(async () => {
                await api.request(
                  `/boards/${selected}/cards/${dialog.card.id}`,
                  {
                    method: "DELETE",
                  },
                );
                await reload();
                setDialog(null);
              }, "Tarjeta eliminada.")
            }
          />
        )}
        {dialog?.type === "activity" && (
          <BoardActivity boardId={selected} close={closeDialog} />
        )}
        {dialog?.type === "wip" && (
          <WipDialog
            {...shared}
            column={dialog.column}
            submit={(wipLimit) =>
              perform(async () => {
                await api.request(
                  `/boards/${selected}/columns/${dialog.column.id}`,
                  { method: "PATCH", body: { wipLimit } },
                );
                await reload();
                setDialog(null);
              }, "Límite guardado.")
            }
          />
        )}
        {dialog?.type === "board" && (
          <BoardForm
            {...shared}
            board={dialog.board}
            submit={(fields) =>
              perform(
                async () => {
                  const result = await api.request(
                    dialog.board ? `/boards/${selected}` : "/boards",
                    { method: dialog.board ? "PATCH" : "POST", body: fields },
                  );
                  await loadBoards();
                  if (dialog.board) await reload();
                  setDialog(null);
                  go(boardPath(result.id));
                },
                dialog.board ? "Cambios guardados." : "Tablero creado.",
              )
            }
            remove={() =>
              perform(async () => {
                await api.request(`/boards/${selected}`, { method: "DELETE" });
                setDialog(null);
                replace("#/");
                await loadBoards();
              }, "Tablero eliminado.")
            }
          />
        )}
        {dialog?.type === "members" && board && (
          <Members
            {...shared}
            api={api}
            board={board}
            user={user}
            invite={(fields) =>
              perform(() =>
                api.request(`/boards/${selected}/invitations`, {
                  method: "POST",
                  body: fields,
                }),
              )
            }
            changeRole={(id, role) =>
              perform(async () => {
                await api.request(`/boards/${selected}/members/${id}`, {
                  method: "PATCH",
                  body: { role },
                });
                await reload();
              })
            }
            remove={(id) =>
              perform(async () => {
                await api.request(`/boards/${selected}/members/${id}`, {
                  method: "DELETE",
                });
                await reload();
              })
            }
            leave={() =>
              perform(async () => {
                await api.request(`/boards/${selected}/members/${user.id}`, {
                  method: "DELETE",
                });
                setDialog(null);
                replace("#/");
                await loadBoards();
              }, `Saliste de «${board.title}».`)
            }
          />
        )}
        {dialog?.type === "account" && (
          <AccountDialog
            {...shared}
            user={user}
            register={register}
            change={changePassword}
            rename={(fields) =>
              perform(async () => {
                setUser(
                  await api.request("/account", {
                    method: "PATCH",
                    body: fields,
                  }),
                );
                setDialog(null);
              }, "Nombre actualizado.")
            }
            removeAccount={(password) =>
              perform(async () => {
                await api.request("/account", {
                  method: "DELETE",
                  body: { password },
                });
                clear();
                replace("#/");
              })
            }
          />
        )}
        {dialog?.type === "help" && (
          <Help close={closeDialog} demo={user.demo} />
        )}
        <Bandeja
          guia={guia}
          ocupado={busy}
          elDialogo={setEnDialogo}
          cambiarRol={user.email?.startsWith("invitado-") ? changeRole : null}
        />
      </div>
    </ContextoGuia.Provider>
  );
}
