import type { ReactNode } from "react";
import type { Role } from "./api";
import { useDemo, useSession } from "./session";
import { ErrorNote } from "./ui";

/**
 * Usuarios públicos de la demostración. No son cuentas guardadas: cada ingreso
 * abre un recinto privado y temporal con ese rol, distinto para cada visitante.
 */
export const PROFILES: Record<
  Role,
  {
    name: string;
    email: string;
    password: string;
    can: string;
  }
> = {
  admin: {
    name: "Dueño del recinto",
    email: "dueno@reservaya.test",
    password: "Dueno.Demo2026",
    can: "Ve quién llega a cada cancha, anota reservas por teléfono, cierra turnos y cambia precios, horarios y cuentas.",
  },
  client: {
    name: "Jugador",
    email: "jugador@reservaya.test",
    password: "Jugador.Demo2026",
    can: "Busca un turno libre, reserva su cancha, ve el comprobante y cancela si no puede ir.",
  },
};

const ROLES = Object.keys(PROFILES) as Role[];

export const demoRole = (email: unknown, password: unknown) =>
  ROLES.find(
    (role) =>
      PROFILES[role].email ===
        String(email ?? "")
          .trim()
          .toLowerCase() && PROFILES[role].password === password,
  );

const SIDES: Record<Role, { title: string; objects: ReactNode }> = {
  // Lo que cada uno deja sobre el mesón, visto desde arriba.
  client: {
    title: "Delante del mesón",
    objects: (
      <>
        <rect x="8" y="22" width="92" height="48" rx="14" />
        <path d="M22 22V70 M86 22V70 M30 46H78 M40 22q14-20 28 0" />
        <ellipse cx="150" cy="38" rx="23" ry="28" />
        <path d="M150 66V94 M143 66h14 M134 20V56 M142 12V64 M150 10V66 M158 12V64 M166 20V56 M128 30H172 M127 40H173 M131 52H169" />
        <circle className="pelota" cx="206" cy="66" r="12" />
        <path className="costura" d="M197 58q8 8 0 16 M215 58q-8 8 0 16" />
      </>
    ),
  },
  admin: {
    title: "Detrás del mesón",
    objects: (
      <>
        <rect x="8" y="14" width="104" height="72" rx="3" />
        <path d="M60 14V86 M18 28H50 M18 40H50 M18 52H50 M18 64H50 M70 28H102 M70 40H102 M70 52H88" />
        <circle cx="152" cy="34" r="17" />
        <circle cx="152" cy="26" r="4" />
        <path d="M147 51V90H157V51 M157 74H165 M157 84H165" />
        <rect x="192" y="18" width="36" height="66" rx="6" />
        <path d="M198 28H222V44H198Z M200 54h4 M208 54h4 M216 54h4 M200 64h4 M208 64h4 M216 64h4 M200 74h4 M208 74h4 M216 74h4" />
      </>
    ),
  },
};

/** Los dos lados de la recepción: quien llega a jugar y quien atiende. */
export function DemoSide({ role }: { role: Role }) {
  const session = useSession();
  const demo = useDemo();
  if (!session.data?.demo_available || session.data.account) return null;
  const profile = PROFILES[role];
  return (
    <section className={`lado ${role}`} aria-labelledby={`lado-${role}`}>
      <svg viewBox="0 0 236 100" aria-hidden="true">
        {SIDES[role].objects}
      </svg>
      <p className="lado-lugar">{SIDES[role].title}</p>
      <h2 id={`lado-${role}`}>{profile.name}</h2>
      <p>{profile.can}</p>
      <dl>
        <dt>Usuario</dt>
        <dd>{profile.email}</dd>
        <dt>Clave</dt>
        <dd>{profile.password}</dd>
      </dl>
      <button
        type="button"
        className="button"
        disabled={demo.isPending}
        onClick={() => demo.mutate(role)}
      >
        {demo.isPending && demo.variables === role
          ? "Preparando tu recinto…"
          : `Entrar como ${role === "admin" ? "dueño" : "jugador"}`}
      </button>
      {demo.variables === role && <ErrorNote error={demo.error} />}
    </section>
  );
}
