import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { accountName, ApiError, call, errorText, Game, json } from "./api";
import { Caso } from "./Caso";
import { Ingresar } from "./Ingresar";
import { Portada } from "./Portada";
import { guiaJugador, olvidarJugador, useGuia } from "./Recado";
import { Cuenta, Ranking, Recepcion } from "./Recepcion";
import { Resolucion } from "./Resolucion";

// El panel lo abre muy poca gente: no se descarga con el juego.
const Admin = lazy(() => import("./Admin"));
const KEY = "interrogatorio_token";
const readHash = () => location.hash.replace(/^#\/?/, "");

export const go = (route: string) => {
  location.hash = "#/" + route;
};

export function App() {
  const [token, setToken] = useState(() => localStorage.getItem(KEY) || "");
  const [route, setRoute] = useState(readHash);
  const [notice, setNotice] = useState("");
  const main = useRef<HTMLElement>(null);
  const { jugador } = useGuia();
  const first = useRef(true);

  useEffect(() => {
    const change = () => {
      setNotice("");
      setRoute(readHash());
    };
    addEventListener("hashchange", change);
    return () => removeEventListener("hashchange", change);
  }, []);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [route, token]);

  const enter = useCallback((value: string) => {
    localStorage.setItem(KEY, value);
    setNotice("");
    setToken(value);
  }, []);

  const leave = useCallback((message = "") => {
    localStorage.removeItem(KEY);
    olvidarJugador();
    setToken("");
    setNotice(message);
  }, []);

  /** Un 401 significa sesión vencida: se vuelve a la portada con el motivo. */
  const fail = useCallback(
    (e: unknown) => {
      if (e instanceof ApiError && e.status === 401) {
        leave(e.message);
        return "";
      }
      return errorText(e);
    },
    [leave],
  );

  const user = accountName(token);
  const [section, id] = route.split("/");
  let page: React.ReactNode;
  if (section === "admin")
    page = (
      <Suspense fallback={<p role="status">Abriendo el panel…</p>}>
        <Admin />
      </Suspense>
    );
  else if (section === "ranking") page = <Ranking />;
  else if (!token)
    page =
      section === "ingresar" ? <Ingresar enter={enter} /> : <Portada enter={enter} />;
  else if (section === "caso" && /^\d+$/.test(id ?? ""))
    page = <Partida key={id} id={id} token={token} fail={fail} />;
  else if (section === "cuenta" && !user) page = <Cuenta token={token} enter={enter} />;
  else page = <Recepcion token={token} user={user} fail={fail} />;

  const logout = () => {
    if (
      !user &&
      !confirm(
        "Entraste como invitado. Si sales, no podrás volver a abrir tus casos. ¿Salir igual?",
      )
    )
      return;
    leave();
    go("");
  };

  /** «Guía» vuelve al caso de práctica pendiente o la ofrece otra vez. */
  const guide = () => {
    if (jugador.caso && jugador.estado !== "lista") {
      guiaJugador({ estado: "activa" });
      go(`caso/${jugador.caso}`);
    } else {
      guiaJugador({ estado: undefined, caso: undefined });
      go("");
    }
  };

  return (
    <>
      <a
        className="saltar"
        href="#contenido"
        onClick={(e) => {
          e.preventDefault();
          main.current?.focus();
        }}
      >
        Saltar al contenido
      </a>
      <header className="cabecera">
        <a className="marca" href="#/">
          Interrogatorio
        </a>
        <nav aria-label="Principal">
          {token && <a href="#/">Casillero</a>}
          <a href="#/ranking">Ranking</a>
          {token && section !== "admin" && (
            <button className="enlace" onClick={guide}>
              Guía
            </button>
          )}
          {!token && <a href="#/ingresar">Ingresar</a>}
          {token && !user && <a href="#/cuenta">Crear cuenta</a>}
          {token && (
            <button className="enlace" onClick={logout}>
              Salir{user && <span className="usuario"> ({user})</span>}
            </button>
          )}
          <a
            className="volver-portafolio"
            href="https://gervasio.sbs/#interrogatorio"
            title="Volver al portafolio de Gervasio Torres"
          >
            Portafolio
          </a>
        </nav>
      </header>
      <main id="contenido" ref={main} tabIndex={-1}>
        {notice && (
          <p className="aviso error" role="alert">
            {notice}
          </p>
        )}
        {page}
      </main>
      <footer className="pie">
        <p>
          Una historia ficticia de{" "}
          <a href="https://gervasio.sbs/interrogatorio/">Gervasio Torres</a>. El hotel,
          las personas y los hechos no existen.
        </p>
        <a href="#/admin">Libro del turno (administración)</a>
      </footer>
    </>
  );
}

function Partida(props: { id: string; token: string; fail: (e: unknown) => string }) {
  const { id, token, fail } = props;
  const [game, setGame] = useState<Game | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setError("");
    try {
      setGame(await json<Game>(`/games/${id}`, token));
    } catch (e) {
      setError(fail(e));
    }
  }, [id, token, fail]);
  useEffect(() => void load(), [load]);
  useEffect(() => {
    document.title = game ? `${game.case.title} | Interrogatorio` : "Interrogatorio";
    return () => {
      document.title = "Interrogatorio";
    };
  }, [game]);

  if (error)
    return (
      <section className="hoja angosta">
        <h1>No se pudo abrir el caso</h1>
        <p role="alert">{error}</p>
        <div className="fila">
          <button className="boton" onClick={load}>
            Reintentar
          </button>
          <a className="boton suave" href="#/">
            Volver al casillero
          </a>
        </div>
      </section>
    );
  if (!game) return <p role="status">Abriendo el expediente…</p>;
  return game.result ? (
    <Resolucion game={game} result={game.result} token={token} fail={fail} />
  ) : (
    <Caso game={game} setGame={setGame} reload={load} token={token} fail={fail} />
  );
}

/** Abre un caso nuevo y lleva a su página. */
export async function openCase(token: string, body: object) {
  const r = await call("/games", token, "POST", body);
  const { id } = (await r.json()) as Game;
  go(`caso/${id}`);
  return id;
}
