import { useDemo, useSession } from "./session";
import { ErrorNote } from "./ui";

export function DemoInvite() {
  const session = useSession();
  const demo = useDemo();
  if (!session.data?.demo_available || session.data.account) return null;
  return (
    <section className="invite" aria-labelledby="invite-title">
      <div>
        <h2 id="invite-title">Pruébalo desde los dos lados</h2>
        <p>
          Abre un recinto de prueba solo para ti, con datos ficticios y sin
          crear cuenta. Reserva como jugador, administra como dueño y cambia de
          uno a otro cuando quieras. Se borra solo a las 4 horas.
        </p>
        <ErrorNote error={demo.error} />
      </div>
      <div className="invite-actions">
        <button
          type="button"
          className="button"
          disabled={demo.isPending}
          onClick={() => demo.mutate("admin")}
        >
          {demo.isPending ? "Preparando tu recinto…" : "Probar como dueño"}
        </button>
        <button
          type="button"
          className="button quiet"
          disabled={demo.isPending}
          onClick={() => demo.mutate("client")}
        >
          Probar como jugador
        </button>
      </div>
    </section>
  );
}
