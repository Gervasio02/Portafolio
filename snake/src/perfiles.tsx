import { Tail } from "./Drawings";

/**
 * Usuario público para recorrer la moderación. Abre la sesión de demostración,
 * que en el servidor solo puede consultar: el ranking es de personas reales.
 */
const MODERADOR = { name: "moderador", password: "Moderador.Demo2026" };
export const isDemoModerator = (name: string, password: string) =>
  name.trim().toLowerCase() === MODERADOR.name &&
  password === MODERADOR.password;

/** El poste a la entrada del sendero: cada flecha lleva a un rol. */
export function DemoProfiles({
  busy,
  onPlay,
  onModerate,
}: {
  busy: boolean;
  onPlay: () => void;
  onModerate: () => void;
}) {
  return (
    <section className="signpost" aria-labelledby="profiles-title">
      <h2 id="profiles-title">Usuarios de demostración</h2>
      <ul>
        <li className="arrow to-field">
          <div className="arrow-body">
            <h3>Jugador, al terreno</h3>
            <Tail ratio={0.45} />
            <p>
              Juega los tres terrenos y el desafío del día. No usa nombre ni
              contraseña: una cuenta solo hace falta para aparecer en el
              ranking.
            </p>
            <button className="button" disabled={busy} onClick={onPlay}>
              Jugar sin cuenta
            </button>
          </div>
        </li>
        <li className="arrow to-hut">
          <div className="arrow-body">
            <h3>Moderador, a la caseta del guardaparque</h3>
            <p>
              Cuida el ranking: revisa partidas raras, cuentas y bitácora. Aquí
              solo mira, porque juegan personas reales.
            </p>
            <dl>
              <div>
                <dt>Nombre</dt>
                <dd>{MODERADOR.name}</dd>
              </div>
              <div>
                <dt>Contraseña</dt>
                <dd>{MODERADOR.password}</dd>
              </div>
            </dl>
            <button className="button" disabled={busy} onClick={onModerate}>
              Entrar como moderador
            </button>
          </div>
        </li>
      </ul>
    </section>
  );
}
