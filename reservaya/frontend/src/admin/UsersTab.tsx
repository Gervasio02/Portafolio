import { useDeferredValue, useState } from "react";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { api, apiPage, type User } from "../api";
import { plural } from "../format";
import { useSession } from "../session";
import { Contact, Dialog, ErrorNote } from "../ui";

type Change = { user: User; data: { active?: boolean; role?: User["role"] } };

const describe = ({ user, data }: Change) =>
  data.active === false
    ? {
        title: `Desactivar a ${user.name}`,
        text: `No podrá ingresar ni reservar.${user.upcoming ? ` Sus ${user.upcoming} reservas por jugar siguen en pie: cancélalas desde Reservas si corresponde.` : ""}`,
        action: "Desactivar cuenta",
      }
    : data.active
      ? {
          title: `Reactivar a ${user.name}`,
          text: "Podrá volver a ingresar con su misma contraseña.",
          action: "Reactivar cuenta",
        }
      : data.role === "admin"
        ? {
            title: `Dar administración a ${user.name}`,
            text: "Verá todas las reservas y podrá cambiar precios, horarios y cuentas.",
            action: "Dar administración",
          }
        : {
            title: `Quitar administración a ${user.name}`,
            text: "Conserva su cuenta de jugador, sin acceso a Mi recinto.",
            action: "Quitar administración",
          };

export function UsersTab() {
  const cache = useQueryClient();
  const session = useSession();
  const [q, setQ] = useState("");
  const [change, setChange] = useState<Change | null>(null);
  const search = useDeferredValue(q.trim());
  const users = useQuery({
    queryKey: ["admin", "users", search],
    queryFn: () =>
      apiPage<User>(`/admin/users?q=${encodeURIComponent(search)}`),
    placeholderData: keepPreviousData,
  });
  const save = useMutation({
    mutationFn: ({ user, data }: Change) =>
      api<User>(`/admin/users/${user.id}`, "PATCH", data),
    onSuccess: () => setChange(null),
    onSettled: () =>
      void cache.invalidateQueries({ queryKey: ["admin", "users"] }),
  });
  const ask = (next: Change) => {
    save.reset();
    setChange(next);
  };
  const text = change && describe(change);
  return (
    <section aria-label="Cuentas">
      <div className="filter-form" role="search">
        <label className="wide">
          Buscar
          <input
            type="search"
            maxLength={100}
            placeholder="Nombre o correo"
            value={q}
            onChange={(event) => setQ(event.target.value)}
          />
        </label>
      </div>
      <ErrorNote error={users.error} retry={() => void users.refetch()} />
      {users.isPending && <p role="status">Cargando cuentas…</p>}
      {users.data &&
        (users.data.items.length ? (
          <>
            <p role="status">
              {plural(users.data.total, "cuenta", "cuentas")}
              {users.data.total > users.data.items.length &&
                `. Se muestran las primeras ${users.data.items.length}: busca para acotar`}
            </p>
            <table className="table">
              <thead>
                <tr>
                  <th>Persona</th>
                  <th>Rol</th>
                  <th>Reservas</th>
                  <th>Estado</th>
                  <th>
                    <span className="sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {users.data.items.map((user) => (
                  <tr key={user.id}>
                    <td data-label="Persona">
                      {user.name}
                      <small>
                        <Contact text={user.email} />
                      </small>
                    </td>
                    <td data-label="Rol">
                      {user.role === "admin" ? "Administración" : "Jugador"}
                    </td>
                    <td data-label="Reservas">
                      {user.bookings}
                      {user.upcoming > 0 && (
                        <small>{user.upcoming} por jugar</small>
                      )}
                    </td>
                    <td data-label="Estado">
                      <span
                        className={`status ${user.active ? "confirmed" : "cancelled"}`}
                      >
                        {user.active ? "Activa" : "Desactivada"}
                      </span>
                    </td>
                    <td>
                      {user.id === session.data?.account?.id ? (
                        <span className="muted">Eres tú</span>
                      ) : (
                        <div className="row-actions">
                          <button
                            type="button"
                            className="link"
                            onClick={() =>
                              ask({
                                user,
                                data: {
                                  role:
                                    user.role === "admin" ? "client" : "admin",
                                },
                              })
                            }
                          >
                            {user.role === "admin"
                              ? "Quitar administración"
                              : "Dar administración"}
                          </button>
                          <button
                            type="button"
                            className={`link ${user.active ? "danger" : ""}`}
                            onClick={() =>
                              ask({ user, data: { active: !user.active } })
                            }
                          >
                            {user.active ? "Desactivar" : "Reactivar"}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : (
          <p className="empty">Nadie coincide con «{search}».</p>
        ))}
      {change && text && (
        <Dialog title={text.title} onClose={() => setChange(null)}>
          <div className="stack">
            <p>{text.text}</p>
            <ErrorNote error={save.error} />
            <div className="dialog-actions">
              <button
                type="button"
                className={`button ${change.data.active === false ? "danger" : ""}`}
                disabled={save.isPending}
                onClick={() => save.mutate(change)}
              >
                {save.isPending ? "Guardando…" : text.action}
              </button>
              <button
                type="button"
                className="button quiet"
                onClick={() => setChange(null)}
              >
                Volver
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </section>
  );
}
