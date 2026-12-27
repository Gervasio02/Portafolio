import { useDemo, useSession } from "./session";
import { ErrorNote } from "./ui";

export function DemoInvite() {
  const session = useSession();
  const demo = useDemo();
  if (!session.data?.demo_available || session.data.account) return null;
  return (
    <section className="invite" aria-labelledby="invite-title">
      <div>
        <h2 id="invite-title">Entra a un recinto de prueba</h2>
        <p>
          Es una copia solo para ti, con datos ficticios y sin crear cuenta.
          Juega un turno o atiende la recepción, y cambia de lado cuando
          quieras. Se borra a las 4 horas.
        </p>
        <ErrorNote error={demo.error} />
      </div>
      <div className="invite-actions">
        <button
          type="button"
          className="button"
          disabled={demo.isPending}
          onClick={() => demo.mutate("client")}
        >
          {demo.isPending ? "Preparando tu recinto…" : "Probar como jugador"}
        </button>
        <button
          type="button"
          className="button quiet"
          disabled={demo.isPending}
          onClick={() => demo.mutate("admin")}
        >
          Probar como dueño
        </button>
      </div>
    </section>
  );
}
