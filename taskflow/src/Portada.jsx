import { Logo } from "./ui.jsx";

const FUNCIONES = [
  [
    "Tableros con un objetivo",
    "Cada tablero dice para qué existe y separa lo pendiente, lo que está en curso y lo terminado.",
  ],
  [
    "La semana a la vista",
    "Lo atrasado primero y luego los próximos siete días, con la persona a cargo de cada entrega.",
  ],
  [
    "Plazos que avisan",
    "Fecha límite por tarjeta y un plazo de atención en horas que avisa cuando se cumple.",
  ],
  [
    "Límite de trabajo en curso",
    "Una columna llena no recibe más tarjetas hasta que alguien termine una.",
  ],
  [
    "Permisos por tablero",
    "Dueño, editor o lector. El servidor revisa cada cambio, no solo la pantalla.",
  ],
  [
    "Administración",
    "Cuentas, bloqueo de accesos, traspaso de tableros y un registro de quién hizo qué.",
  ],
];

const SEMANA = [
  ["Atrasadas", "late", [["Revisar accesibilidad en móvil", "Carla"]]],
  [
    "Hoy",
    "today",
    [
      ["Preparar demostración", "Bruno"],
      ["Reproducir error de sincronización", "Bruno"],
    ],
  ],
  ["Mañana", "", []],
  ["Jueves", "", [["Redactar guía de inicio", "Ana"]]],
];

export function Portada({
  entrar,
  crear,
  invitado,
  administrar,
  ocupado,
  error,
}) {
  return (
    <div className="portada">
      <header className="portada-top">
        <Logo />
        <button className="button ghost" onClick={entrar}>
          Iniciar sesión
        </button>
      </header>
      <main>
        <section className="portada-hero">
          <h1>Detecta a tiempo el trabajo que puede bloquear una entrega.</h1>
          <div className="portada-intro">
            <p>
              TaskFlow ordena las tareas de un equipo en tableros y pone delante
              lo que está atrasado, lo que vence hoy y quién lo tiene.
            </p>
            {error && (
              <p className="alert" role="alert">
                {error}
              </p>
            )}
            <div className="portada-acciones">
              <button
                className="button primary"
                disabled={ocupado}
                onClick={invitado}
              >
                {ocupado
                  ? "Preparando tu demostración…"
                  : "Entrar como invitado"}
              </button>
              <button className="button secondary" onClick={crear}>
                Crear una cuenta
              </button>
            </div>
            <p className="hint">
              Como invitado recibes tu propia copia con datos ficticios: puedes
              mover y editar todo, nadie más la ve y se borra a las 24 horas.
            </p>
          </div>
        </section>
        <div className="portada-semana" aria-hidden="true">
          {SEMANA.map(([dia, tono, tarjetas]) => (
            <div key={dia} className={tono}>
              <strong>{dia}</strong>
              {tarjetas.map(([titulo, persona]) => (
                <p key={titulo}>
                  {titulo}
                  <span>{persona}</span>
                </p>
              ))}
              {!tarjetas.length && <em>Libre</em>}
            </div>
          ))}
        </div>
        <section
          className="portada-funciones"
          aria-labelledby="portada-funciones"
        >
          <h2 id="portada-funciones">Qué puedes hacer</h2>
          <dl>
            {FUNCIONES.map(([titulo, texto]) => (
              <div key={titulo}>
                <dt>{titulo}</dt>
                <dd>{texto}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section className="portada-admin" aria-labelledby="portada-admin">
          <div>
            <h2 id="portada-admin">Mira también cómo se administra</h2>
            <p>
              Recorre el panel con cuentas ficticias: usuarios, tableros y
              registro de cambios. Es de solo consulta.
            </p>
          </div>
          <button
            className="button secondary"
            disabled={ocupado}
            onClick={administrar}
          >
            Ver el panel de administración
          </button>
        </section>
      </main>
      <footer className="portada-pie">
        <p>
          Proyecto de Gervasio Torres, hecho con React, Express, Prisma y
          PostgreSQL.
        </p>
        <a href="https://gervasio.sbs/taskflow/">Cómo está hecho</a>
        <a href="https://github.com/Gervasio02/Portafolio/tree/main/taskflow">
          Código
        </a>
      </footer>
    </div>
  );
}
