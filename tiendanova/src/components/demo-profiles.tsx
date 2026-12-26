"use client";

import { startDemo } from "@/app/actions";
import { demoProfiles, type DemoRole } from "@/lib/demo-profiles";
import { Feedback, useServerForm } from "./fields";
import { Piece } from "./piece";

const sides = {
  cliente: { place: "Delante del mesón", art: ["keyboard", "lamp"] },
  dueno: { place: "Detrás del mesón", art: ["box", "box"] },
} as const;

/** Un lado del mesón: qué hace ese rol, su usuario, su clave y su entrada. */
export function DemoProfile({
  role,
  returnTo,
}: {
  role: DemoRole;
  returnTo?: string;
}) {
  const { state, pending, form } = useServerForm(startDemo);
  const profile = demoProfiles[role];
  const side = sides[role];
  return (
    <section className={`side ${role}`} aria-labelledby={`side-${role}`}>
      <div className="side-pieces" aria-hidden>
        {side.art.map((art, index) => (
          <Piece key={index} art={art} view="front" />
        ))}
      </div>
      <h2 id={`side-${role}`}>
        {profile.name}
        <small>{side.place}</small>
      </h2>
      <p>{profile.can}</p>
      <dl>
        <div>
          <dt>Usuario</dt>
          <dd>{profile.email}</dd>
        </div>
        <div>
          <dt>Clave</dt>
          <dd>{profile.password}</dd>
        </div>
      </dl>
      <form {...form}>
        <input type="hidden" name="perfil" value={role} />
        <input type="hidden" name="returnTo" value={returnTo || ""} />
        <button className="button tape wide" disabled={pending}>
          {pending ? "Preparando tu cuenta…" : `Entrar como ${profile.short}`}
        </button>
        <Feedback state={state} />
      </form>
    </section>
  );
}
