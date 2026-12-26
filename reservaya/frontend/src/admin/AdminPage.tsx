import type { ReactNode } from "react";
import { Link, NavLink, useParams } from "react-router-dom";
import { useSession } from "../session";
import { useGuia } from "../guia";
import { ErrorNote, usePageTitle } from "../ui";
import { AgendaTab } from "./AgendaTab";
import { BookingsTab } from "./BookingsTab";
import { CourtsTab } from "./CourtsTab";
import { ReportTab } from "./ReportTab";
import { ScheduleTab } from "./ScheduleTab";
import { UsersTab } from "./UsersTab";

const TABS: Record<string, { label: string; view: () => ReactNode }> = {
  agenda: { label: "Recepción", view: () => <AgendaTab /> },
  reservas: { label: "Reservas", view: () => <BookingsTab /> },
  canchas: { label: "Canchas y precios", view: () => <CourtsTab /> },
  horarios: { label: "Horarios y cierres", view: () => <ScheduleTab /> },
  cuentas: { label: "Cuentas", view: () => <UsersTab /> },
  resumen: { label: "Resumen", view: () => <ReportTab /> },
};

export default function AdminPage() {
  const { tab = "agenda" } = useParams();
  const { marca } = useGuia();
  const session = useSession();
  const role = session.data?.account?.role;
  const current = TABS[tab];
  usePageTitle(current ? `${current.label}, mi recinto` : "Mi recinto");
  return (
    <main id="contenido" className="container page">
      <h1>Mi recinto</h1>
      {session.isPending ? (
        <p role="status">Comprobando tu acceso…</p>
      ) : session.error ? (
        <ErrorNote error={session.error} retry={() => void session.refetch()} />
      ) : role !== "admin" ? (
        <div className="empty">
          <p>
            {role
              ? "Tu cuenta es de jugador. Esta sección es para quien administra el recinto."
              : "Ingresa con la cuenta que administra el recinto."}
          </p>
          {role ? (
            <Link className="button" to="/">
              Ver turnos libres
            </Link>
          ) : (
            <Link className="button" to="/ingresar?next=/admin">
              Ingresar
            </Link>
          )}
        </div>
      ) : (
        <>
          <nav className="tabs" aria-label="Secciones del recinto">
            {Object.entries(TABS).map(([key, { label }]) => (
              <NavLink
                key={key}
                end
                to={key === "agenda" ? "/admin" : `/admin/${key}`}
                {...marca(
                  key === "canchas" ? "canchas" : "reabierto",
                  key === "canchas" || (key === "agenda" && tab !== "agenda"),
                )}
              >
                {label}
              </NavLink>
            ))}
          </nav>
          {current ? (
            current.view()
          ) : (
            <p>
              Esa sección no existe. <Link to="/admin">Ir a recepción</Link>
            </p>
          )}
        </>
      )}
    </main>
  );
}
