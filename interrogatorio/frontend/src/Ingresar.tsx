import { useState } from "react";
import { errorText, json, savePanel } from "./api";
import { Llavero, Retrato } from "./Objetos";
import { Acceso } from "./Portada";

/**
 * Usuario público para recorrer la administración. Abre la sesión de
 * observador, que en el servidor solo puede consultar.
 */
const OBSERVADOR = { username: "observador", password: "Observador.Demo2026" };
const isObserver = (username: string, password: string) =>
  username.trim().toLowerCase() === OBSERVADOR.username &&
  password === OBSERVADOR.password;

const observe = async () => {
  savePanel(await json("/admin/demo", "", "POST"));
  location.hash = "#/admin";
};

/** Para `Acceso`: abre el panel si se escribe el usuario de demostración. */
export const demoShortcut = (username: string, password: string) =>
  isObserver(username, password) ? observe() : null;

export function Ingresar({ enter }: { enter: (token: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }
  const play = async () => {
    enter((await json<{ token: string }>("/auth/guest", "", "POST")).token);
    location.hash = "#/";
  };
  return (
    <div className="ingresar">
      <h1>Firma el libro de registro</h1>
      <p className="bajada">
        Los dos primeros nombres son de demostración: entra con cualquiera. El tercer
        renglón es para tu cuenta.
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="libro registro">
        <section className="renglon" aria-labelledby="r-jugador">
          <Llavero suelto>204</Llavero>
          <div>
            <h2 id="r-jugador">Jugador</h2>
            <p>
              Investiga: abre un caso, interroga, muestra pruebas y acusa. Sus casos
              quedan en este navegador por 30 días.
            </p>
          </div>
          <dl>
            <div>
              <dt>Usuario</dt>
              <dd>No necesita</dd>
            </div>
            <div>
              <dt>Clave</dt>
              <dd>No necesita</dd>
            </div>
          </dl>
          <button className="boton" disabled={busy} onClick={() => run(play)}>
            Entrar como jugador
          </button>
        </section>
        <section className="renglon" aria-labelledby="r-observador">
          <Retrato nombre="Samuel Ibáñez" />
          <div>
            <h2 id="r-observador">Observador de la administración</h2>
            <p>
              Lee el libro del turno: resumen, partidas y expedientes. No cambia nada,
              porque ahí hay partidas de otras personas.
            </p>
          </div>
          <dl>
            <div>
              <dt>Usuario</dt>
              <dd className="copiable">{OBSERVADOR.username}</dd>
            </div>
            <div>
              <dt>Clave</dt>
              <dd className="copiable">
                Observador.
                <wbr />
                Demo2026
              </dd>
            </div>
          </dl>
          <button className="boton" disabled={busy} onClick={() => run(observe)}>
            Entrar como observador
          </button>
        </section>
        <section className="renglon propio" aria-label="Tu cuenta">
          <Llavero suelto>?</Llavero>
          <Acceso
            enter={enter}
            done={() => (location.hash = "#/")}
            shortcut={demoShortcut}
          />
        </section>
      </div>
    </div>
  );
}
