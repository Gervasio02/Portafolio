import { useCallback, useContext, useEffect, useState } from "react";
import { Search } from "lucide-react";
import { ContextoGuia } from "./guia-contexto.js";
import { ConfirmButton, Modal, displayMoment, plural } from "./ui.jsx";
import "./admin.css";

const tabs = { users: "Cuentas", boards: "Tableros", events: "Registro" };
const day = (value) =>
  value
    ? new Date(value).toLocaleDateString("es-CL", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "Nunca";

function UserDialog({ item, self, demo, act, close, error, busy }) {
  const [password, setPassword] = useState("");
  const locked = (item.isDemo && !demo) || self || busy;
  return (
    <Modal title={item.name} close={close} error={error}>
      <div className="stack">
        <p>
          {item.email}. Tiene {plural(item.boards, "tablero", "tableros")} y es
          dueño de {item.owned.toLocaleString("es-CL")}.
        </p>
        {((item.isDemo && !demo) || self) && (
          <p className="notice">
            {self
              ? "Es tu propia cuenta: adminístrala desde «Mi cuenta»."
              : "Es una persona ficticia de la demostración y no se administra."}
          </p>
        )}
        <section>
          <h3>Rol en TaskFlow</h3>
          <p className="hint">
            {item.admin
              ? "Administra todas las cuentas y tableros."
              : "Usa sus tableros. No ve esta sección."}
          </p>
          <button
            className="button secondary"
            disabled={locked}
            onClick={() =>
              act("PATCH", `/admin/users/${item.id}`, { admin: !item.admin })
            }
          >
            {item.admin ? "Quitar administración" : "Hacer administrador"}
          </button>
        </section>
        <section>
          <h3>Acceso</h3>
          <p className="hint">
            {item.disabled
              ? "La cuenta está bloqueada: no puede ingresar, pero conserva sus tableros."
              : "Bloquear cierra sus sesiones de inmediato y conserva sus tableros."}
          </p>
          <button
            className="button secondary"
            data-guia={item.disabled ? undefined : "bloquear"}
            disabled={locked}
            onClick={() =>
              act("PATCH", `/admin/users/${item.id}`, {
                disabled: !item.disabled,
              })
            }
          >
            {item.disabled ? "Desbloquear cuenta" : "Bloquear cuenta"}
          </button>
        </section>
        <section>
          <h3>Contraseña olvidada</h3>
          {password ? (
            <div className="notice" role="status">
              <p>
                Contraseña temporal: <code>{password}</code>
              </p>
              <p>
                Entrégala por un medio seguro. No volverá a mostrarse y deberá
                cambiarla al ingresar.
              </p>
            </div>
          ) : (
            <>
              <p className="hint">
                Genera una contraseña temporal y cierra sus sesiones.
              </p>
              <button
                className="button secondary"
                disabled={locked}
                onClick={async () => {
                  const result = await act(
                    "POST",
                    `/admin/users/${item.id}/password`,
                    undefined,
                    true,
                  );
                  if (result) setPassword(result.password);
                }}
              >
                Generar contraseña temporal
              </button>
            </>
          )}
        </section>
        <ConfirmButton
          label="Eliminar cuenta"
          question={`Se borrará la cuenta de ${item.name}. Sus tarjetas quedan sin responsable y no se puede deshacer.`}
          confirm="Eliminar cuenta"
          disabled={locked}
          action={() => act("DELETE", `/admin/users/${item.id}`)}
        />
      </div>
    </Modal>
  );
}

function BoardDialog({ item, demo, act, close, error, busy, api }) {
  const [email, setEmail] = useState("");
  const [people, setPeople] = useState([]);
  // Quién puede recibirlo: escribir el correo sigue sirviendo para cualquiera.
  useEffect(() => {
    const controller = new AbortController();
    api
      .request("/admin/users?q=&page=1", { signal: controller.signal })
      .then(({ items }) =>
        setPeople(
          items
            .filter(
              ({ email, disabled }) => !disabled && email !== item.owner?.email,
            )
            .slice(0, 5),
        ),
      )
      .catch(() => {});
    return () => controller.abort();
  }, [api, item.owner?.email]);
  return (
    <Modal title={item.title} close={close} error={error}>
      <div className="stack">
        <p>
          A cargo de {item.owner?.name ?? "nadie"}, con{" "}
          {plural(item.members, "persona", "personas")} y{" "}
          {plural(item.cards, "tarjeta", "tarjetas")}. El contenido de las
          tarjetas es privado de sus miembros.
        </p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void act(
              "PATCH",
              `/admin/boards/${item.id}/owner`,
              Object.fromEntries(new FormData(event.currentTarget)),
            );
          }}
        >
          <h3>Traspasar a otra persona</h3>
          {people.length > 0 && (
            <div className="elegir" role="group" aria-label="Quién lo recibe">
              {people.map((person) => (
                <button
                  key={person.id}
                  type="button"
                  data-guia={email ? undefined : "quien"}
                  aria-pressed={email === person.email}
                  onClick={() => setEmail(person.email)}
                >
                  {person.name}
                </button>
              ))}
            </div>
          )}
          <label>
            Correo del nuevo dueño
            <input
              name="ownerEmail"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              placeholder={
                demo ? "Elige arriba o escribe un correo" : "nombre@empresa.cl"
              }
            />
          </label>
          <p className="hint">El dueño actual queda como editor del tablero.</p>
          <button
            className="button primary"
            data-guia="traspasar"
            disabled={busy}
          >
            Traspasar tablero
          </button>
        </form>
        <ConfirmButton
          label="Eliminar tablero"
          question={`Se borrará «${item.title}» con ${plural(item.cards, "tarjeta", "tarjetas")} para todas sus personas. No se puede deshacer.`}
          confirm="Eliminar tablero"
          disabled={busy}
          action={() => act("DELETE", `/admin/boards/${item.id}`)}
        />
      </div>
    </Modal>
  );
}

export function Admin({ api, user }) {
  const [tab, setTab] = useState("users");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [summary, setSummary] = useState(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [dialogError, setDialogError] = useState("");
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  const { anotar } = useContext(ContextoGuia);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(query);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  const load = useCallback(
    async (signal) => {
      try {
        const params = new URLSearchParams({ q: search, page });
        const [totals, result] = await Promise.all([
          api.request("/admin/summary", { signal }),
          api.request(
            tab === "events" ? "/admin/events" : `/admin/${tab}?${params}`,
            { signal },
          ),
        ]);
        if (signal?.aborted) return;
        setSummary(totals);
        setData({ tab, result });
        setError("");
      } catch (failure) {
        if (!signal?.aborted) setError(failure.message);
      }
    },
    [api, tab, search, page],
  );
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function act(method, path, body, keepOpen = false) {
    setBusy(true);
    setDialogError("");
    try {
      const result = await api.request(path, { method, body });
      if (body?.disabled) anotar("bloquea");
      if (path.endsWith("/owner")) anotar("traspasa");
      if (!keepOpen) {
        setOpen(null);
        setDone("Cambio aplicado y anotado en el registro.");
      }
      await load();
      return result ?? true;
    } catch (failure) {
      setDialogError(failure.message);
      return undefined;
    } finally {
      setBusy(false);
    }
  }

  const result = data?.tab === tab ? data.result : null;
  const dialog = {
    item: open?.item,
    demo: user.demo,
    act,
    busy,
    error: dialogError,
    close: () => {
      setDialogError("");
      setOpen(null);
    },
  };
  const show = (type, item) => {
    setDone("");
    setOpen({ type, item });
    if (type === "board") anotar("abre-tablero");
    else if (item.id !== user.id) anotar("abre-cuenta");
  };

  return (
    <div className="admin">
      <header className="page-head">
        <div>
          <h1>Administración</h1>
          <p>
            Cuentas, tableros y registro de cambios. No muestra el contenido de
            las tarjetas.
            {user.demo &&
              " Estas personas son ficticias y solo existen en tu copia: puedes bloquearlas, cambiarles el rol o eliminarlas."}
          </p>
        </div>
      </header>
      {summary && (
        <p className="recuento">
          {plural(summary.users, "cuenta", "cuentas")}:{" "}
          {plural(summary.admins, "administra", "administran")} y{" "}
          {summary.disabled
            ? plural(summary.disabled, "está bloqueada", "están bloqueadas")
            : "ninguna está bloqueada"}
          . Hay {plural(summary.boards, "tablero", "tableros")} con{" "}
          {plural(summary.cards, "tarjeta", "tarjetas")}
          {summary.sandboxes !== null &&
            ` y ${plural(summary.sandboxes, "demostración abierta", "demostraciones abiertas")}`}
          .
        </p>
      )}
      <div className="admin-bar">
        <div className="segmented" role="group" aria-label="Sección">
          {Object.entries(tabs).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={tab === key}
              data-guia={`seccion-${key}`}
              onClick={() => {
                if (key === "events") anotar("registro");
                setTab(key);
                setQuery("");
                setSearch("");
                setPage(1);
                setDone("");
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {tab !== "events" && (
          <label className="search">
            <Search size={18} aria-hidden="true" />
            <input
              type="search"
              aria-label={
                tab === "users"
                  ? "Buscar por nombre o correo"
                  : "Buscar por tablero o dueño"
              }
              placeholder={
                tab === "users" ? "Nombre o correo" : "Tablero o dueño"
              }
              maxLength={100}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
        )}
      </div>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      <p className="done" role="status">
        {done}
      </p>
      {!result && !error && <p role="status">Cargando…</p>}
      {result && tab === "users" && (
        <table className="admin-table">
          <caption>{plural(result.total, "cuenta", "cuentas")}</caption>
          <thead>
            <tr>
              <th scope="col">Persona</th>
              <th scope="col">Estado</th>
              <th scope="col">Tableros</th>
              <th scope="col">Último ingreso</th>
              <th scope="col">
                <span className="sr-only">Acciones</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {result.items.map((item) => (
              <tr key={item.id}>
                <th scope="row">
                  {item.name}
                  <span>{item.email}</span>
                </th>
                <td data-label="Estado">
                  <span className="flags">
                    {item.disabled ? (
                      <span className="flag flag-strong">Bloqueada</span>
                    ) : (
                      <span className="flag">Activa</span>
                    )}
                    {item.admin && (
                      <span className="flag flag-today">Administra</span>
                    )}
                    {item.isDemo && <span className="flag">Ficticia</span>}
                    {item.mustChangePassword && (
                      <span className="flag">Clave temporal</span>
                    )}
                  </span>
                </td>
                <td data-label="Tableros">{item.boards}</td>
                <td data-label="Último ingreso">{day(item.lastLoginAt)}</td>
                <td>
                  <button
                    className="button secondary"
                    data-guia={
                      item.id === user.id || item.disabled
                        ? undefined
                        : item.owned
                          ? "cuenta-con-tablero"
                          : "cuenta"
                    }
                    aria-label={`Administrar a ${item.name}`}
                    onClick={() => show("user", item)}
                  >
                    Administrar
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {result && tab === "boards" && (
        <table className="admin-table">
          <caption>{plural(result.total, "tablero", "tableros")}</caption>
          <thead>
            <tr>
              <th scope="col">Tablero</th>
              <th scope="col">Personas</th>
              <th scope="col">Tarjetas</th>
              <th scope="col">Última actividad</th>
              <th scope="col">
                <span className="sr-only">Acciones</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {result.items.map((item) => (
              <tr key={item.id}>
                <th scope="row">
                  {item.title}
                  <span>
                    {item.owner
                      ? `${item.owner.name}, ${item.owner.email}`
                      : "Sin dueño"}
                  </span>
                </th>
                <td data-label="Personas">{item.members}</td>
                <td data-label="Tarjetas">{item.cards}</td>
                <td data-label="Última actividad">
                  {day(item.lastActivityAt ?? item.createdAt)}
                </td>
                <td>
                  <button
                    className="button secondary"
                    data-guia={
                      item.owner?.email === user.email
                        ? "tablero"
                        : "tablero-ajeno"
                    }
                    aria-label={`Administrar ${item.title}`}
                    onClick={() => show("board", item)}
                  >
                    Administrar
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {result && tab === "events" && (
        <ol className="activity-list">
          {result.map((event) => (
            <li key={event.id}>
              <div>
                <strong>{event.actor}</strong>
                <time dateTime={event.createdAt}>
                  {displayMoment(event.createdAt)}
                </time>
              </div>
              <p>{event.detail}</p>
            </li>
          ))}
          {!result.length && (
            <li>
              <p>
                Aún no hay cambios administrativos. Aquí quedará quién hizo qué
                y cuándo.
              </p>
            </li>
          )}
        </ol>
      )}
      {result?.total === 0 && (
        <p>
          {search
            ? `Nada coincide con «${search}». Prueba con otra parte del nombre o del correo.`
            : "Aún no hay registros."}
        </p>
      )}
      {result?.pages > 1 && (
        <nav className="pager" aria-label="Páginas">
          <button
            className="button secondary"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            Anterior
          </button>
          <span>
            Página {result.page} de {result.pages}
          </span>
          <button
            className="button secondary"
            disabled={page >= result.pages}
            onClick={() => setPage(page + 1)}
          >
            Siguiente
          </button>
        </nav>
      )}
      {open?.type === "user" && (
        <UserDialog {...dialog} self={open.item.id === user.id} />
      )}
      {open?.type === "board" && <BoardDialog {...dialog} api={api} />}
    </div>
  );
}
