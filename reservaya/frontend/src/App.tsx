import { lazy, Suspense, useEffect } from "react";
import {
  Link,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import { AuthForm } from "./AuthForm";
import { Guide, GuideButton, GuideProvider } from "./Guide";
import { DemoSide } from "./perfiles";
import { BookingPage } from "./BookingPage";
import { timeOf } from "./format";
import { HomePage } from "./HomePage";
import { ReceiptPage } from "./ReceiptPage";
import { ReservationsPage } from "./ReservationsPage";
import { useDemo, useLogout, useSession } from "./session";
import { ErrorNote, usePageTitle } from "./ui";

// Quien reserva no descarga el panel del recinto.
const AdminPage = lazy(() => import("./admin/AdminPage"));

function Header() {
  const session = useSession();
  const logout = useLogout();
  const demo = useDemo();
  const account = session.data?.account;
  const expires = session.data?.demo_expires_at;
  return (
    <header className="no-print">
      <a className="skip" href="#contenido">
        Saltar al contenido
      </a>
      <div className="topbar">
        <div className="container topbar-inner">
          <Link className="brand" to="/">
            <svg viewBox="0 0 40 24" aria-hidden="true">
              <path d="M1 1H39V23H1Z M20 1V23 M1 7H8V17H1 M39 7H32V17H39" />
              <circle cx="20" cy="12" r="4.5" />
            </svg>
            ReservaYa
          </Link>
          <a
            className="volver-portafolio"
            href="https://gervasio.sbs/#reservaya"
            title="Volver al portafolio de Gervasio Torres"
          >
            Portafolio
          </a>
          <nav aria-label="Principal">
            <NavLink end to="/">
              Turnos
            </NavLink>
            <NavLink to="/reservas">Mis reservas</NavLink>
            {account?.role === "admin" && (
              <NavLink to="/admin">Mi recinto</NavLink>
            )}
            {account ? (
              <button
                type="button"
                onClick={() => logout.mutate()}
                disabled={logout.isPending}
              >
                Salir
              </button>
            ) : (
              !session.isPending && <NavLink to="/ingresar">Ingresar</NavLink>
            )}
          </nav>
        </div>
      </div>
      {expires && account && (
        <div className="demo-bar">
          <div className="container">
            <p>
              Recinto de prueba, solo tuyo, hasta las {timeOf(expires)}. Estás
              como{" "}
              <strong>{account.role === "admin" ? "dueño" : "jugador"}</strong>.
            </p>
            <GuideButton />
            <button
              type="button"
              disabled={demo.isPending}
              onClick={() =>
                demo.mutate(account.role === "admin" ? "client" : "admin")
              }
            >
              {account.role === "admin"
                ? "Cambiar a jugador"
                : "Cambiar a dueño"}
            </button>
          </div>
        </div>
      )}
      <div className="container">
        <ErrorNote error={logout.error ?? demo.error} />
      </div>
    </header>
  );
}

/** Solo rutas internas: `//otro-sitio` también empieza con barra. */
export const safeNext = (next: string | null) =>
  next && /^\/(?![/\\])/.test(next) ? next : null;

function LoginPage() {
  usePageTitle("Ingresar");
  const navigate = useNavigate();
  const [query] = useSearchParams();
  const next = safeNext(query.get("next"));
  const session = useSession();
  const demoOn = Boolean(session.data?.demo_available && !session.data.account);
  return (
    <main id="contenido" className="container page">
      <h1>Recepción</h1>
      {demoOn && (
        <p className="lead">
          Entra con un usuario de demostración y elige de qué lado del mesón
          estás. Recibes un recinto solo tuyo, con datos ficticios, que se borra
          a las 4 horas.
        </p>
      )}
      <div className={`recepcion ${demoOn ? "" : "sola"}`}>
        <DemoSide role="client" />
        <div className="meson">
          <div className="papel">
            <AuthForm
              done={(account) =>
                void navigate(
                  next ?? (account.role === "admin" ? "/admin" : "/"),
                )
              }
            />
          </div>
        </div>
        <DemoSide role="admin" />
      </div>
    </main>
  );
}

function NotFound() {
  usePageTitle("Página no encontrada");
  return (
    <main id="contenido" className="container page">
      <div className="empty">
        <h1>Esa página no existe</h1>
        <Link className="button" to="/">
          Ver turnos libres
        </Link>
      </div>
    </main>
  );
}

export function App() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (!navigator.userAgent.includes("jsdom")) window.scrollTo(0, 0);
  }, [pathname]);
  return (
    <GuideProvider>
      <div className="app">
        <Header />
        <Guide />
        <Suspense
          fallback={
            <main id="contenido" className="container page">
              <p role="status">Abriendo tu recinto…</p>
            </main>
          }
        >
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route
              path="/cancha/:id"
              element={<BookingPage key={pathname} />}
            />
            <Route path="/reservas" element={<ReservationsPage />} />
            <Route path="/reservas/:id/comprobante" element={<ReceiptPage />} />
            <Route path="/ingresar" element={<LoginPage />} />
            <Route path="/admin/:tab?" element={<AdminPage />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
        <footer className="footer no-print">
          <div className="container">
            <span>
              Centro deportivo ficticio de Rancagua, Chile. Ningún pago es real.
            </span>
            <a href="/api/docs">Documentación de la API</a>
          </div>
        </footer>
      </div>
    </GuideProvider>
  );
}
