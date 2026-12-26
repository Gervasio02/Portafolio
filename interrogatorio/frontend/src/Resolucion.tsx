import { useState } from "react";
import { Game, LEVELS, Result } from "./api";
import { openCase } from "./App";
import { Retrato } from "./Objetos";
import { guiaJugador, Papel, useGuia } from "./Recado";

export function Resolucion(props: {
  game: Game;
  result: Result;
  token: string;
  fail: (e: unknown) => string;
}) {
  const { game, result: r, token, fail } = props;
  const [copied, setCopied] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const b = r.breakdown;
  const { jugador } = useGuia();
  const practica = jugador.caso === game.id && jugador.estado === "activa";
  async function another() {
    setBusy(true);
    setError("");
    try {
      await openCase(token, { difficulty: game.case.difficulty });
    } catch (e) {
      setError(fail(e));
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(r.code!);
      setCopied("Código copiado.");
    } catch {
      setCopied("No se pudo copiar. Selecciónalo y cópialo a mano.");
    }
  }
  return (
    <article className="resolucion">
      <header className={r.correct ? "veredicto" : "veredicto fallo"}>
        <div className="arco">
          <Retrato nombre={r.culprit} />
        </div>
        <div>
          <p>
            {game.case.title}, dificultad {LEVELS[game.case.difficulty].toLowerCase()}
          </p>
          <h1>
            {r.correct ? `Fue ${r.culprit}` : `No fue ${r.accused ?? "esa persona"}`}
          </h1>
          <p className="bajada">
            {r.correct
              ? "Tu acusación se sostiene. "
              : `Quien lo hizo fue ${r.culprit}, y ahora sabe que sospechas de otra persona. `}
            {r.motive}.
          </p>
        </div>
      </header>
      {practica && (
        <Papel titulo="Cerraste tu caso de práctica">
          <p>
            {r.correct
              ? "Acusaste con fundamento. "
              : "Mira más abajo quién mintió y qué detalle no calzaba. "}
            En tu casillero hay casos con más personas y con pruebas que hay que
            encontrar.
          </p>
          <div className="recado-botones">
            <button onClick={() => guiaJugador({ estado: "lista" })}>
              Terminar la guía
            </button>
          </div>
        </Papel>
      )}
      <div className="desenlace">
        <section className="hoja cuenta" aria-labelledby="t-cuenta">
          <h2 id="t-cuenta">La cuenta</h2>
          {b ? (
            <dl>
              <div>
                <dt>Caso resuelto</dt>
                <dd>100</dd>
              </div>
              <div>
                <dt>
                  {game.questions} {game.questions === 1 ? "pregunta" : "preguntas"}
                </dt>
                <dd>−{b.questions_cost}</dd>
              </div>
              <div>
                <dt>
                  {b.unchecked === 0
                    ? "Cotejaste las tres pruebas"
                    : `${b.unchecked} ${b.unchecked === 1 ? "prueba" : "pruebas"} sin cotejar con ${r.culprit}`}
                </dt>
                <dd>{b.unchecked === 0 ? "0" : `−${b.unchecked_cost}`}</dd>
              </div>
              {b.total > 100 - b.questions_cost - b.unchecked_cost && (
                <div>
                  <dt>Mínimo por resolver</dt>
                  <dd>10</dd>
                </div>
              )}
            </dl>
          ) : (
            <p>
              {r.correct
                ? "Caso jugado con las reglas anteriores."
                : "Acusar a alguien inocente cierra el caso sin puntos."}
            </p>
          )}
          <p className="puntaje">
            <strong>{r.score}</strong> <span>{r.score === 1 ? "punto" : "puntos"}</span>
          </p>
          {r.code && (
            <p className="codigo">
              Código para que otra persona intente este caso: <code>{r.code}</code>{" "}
              <button className="enlace" onClick={copy}>
                Copiar código
              </button>{" "}
              <span role="status">{copied}</span>
            </p>
          )}
        </section>
        <section className="hoja">
          <h2>Lo que pasó esa noche</h2>
          <ol className="cronologia">
            {r.timeline.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ol>
          <h2>Lo que cada persona callaba</h2>
          <dl className="secretos">
            {r.secrets.map((s) => (
              <div key={s.name}>
                <dt>
                  <Retrato nombre={s.name} />
                  {s.name}
                  {s.lied && <span className="sello">Mintió</span>}
                </dt>
                <dd>{s.secret}</dd>
              </div>
            ))}
          </dl>
          {r.missed_clues.length > 0 && (
            <>
              <h2>Pruebas que no encontraste</h2>
              <ul>
                {r.missed_clues.map((c) => (
                  <li key={c.id}>
                    <strong>{c.title}.</strong> {c.detail}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="fila">
        <button className="boton" disabled={busy} onClick={another}>
          {busy ? "Preparando el caso…" : "Abrir otro caso"}
        </button>
        <a className="boton suave" href="#/">
          Volver al casillero
        </a>
      </div>
    </article>
  );
}
