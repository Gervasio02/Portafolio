import {
  ArrowRight,
  CalendarDays,
  Database,
  Gauge,
  LayoutGrid,
  Link,
  ShieldCheck,
  Target,
  Timer,
  Users,
} from "lucide-react";

const FUNCIONES = [
  [LayoutGrid, "Tableros con objetivo", "Cada tablero dice para qué existe y agrupa sus tarjetas por estado."],
  [Gauge, "Centro de control", "Avance, tareas vencidas y carga por responsable apenas entras."],
  [Timer, "Plazos y SLA", "Cada tarjeta puede tener fecha límite y un SLA en horas que avisa al vencer."],
  [CalendarDays, "Calendario", "Las entregas del mes en una sola vista, sin salir del tablero."],
  [Users, "Roles por tablero", "Dueño, editor o lector: cada persona ve y cambia solo lo que le corresponde."],
  [Link, "Invitaciones", "Un enlace de un solo uso, válido por siete días, para sumar a alguien."],
];

const CONFIANZA = [
  ["98,9 %", "de cobertura de pruebas en la API"],
  ["1", "transacción por movimiento: el orden nunca queda a medias"],
  ["3", "roles validados en el servidor, no solo en la pantalla"],
];

export function Portada({ entrar, crear, invitado, ocupado, error }) {
  return (
    <div className="portada">
      <header className="portada-top">
        <div className="brand">
          <div className="brand-mark">
            <LayoutGrid size={22} strokeWidth={2.5} />
          </div>
          <span>TaskFlow</span>
        </div>
        <button className="button ghost" onClick={entrar}>
          Iniciar sesión
        </button>
      </header>

      <section className="portada-hero">
        <div>
          <p className="eyebrow">TABLEROS KANBAN PARA EQUIPOS</p>
          <h1>Detecta a tiempo el trabajo que puede bloquear una entrega.</h1>
          <p className="portada-lead">
            TaskFlow organiza las tareas de un equipo en tableros, avisa lo que
            se está atrasando y deja claro quién puede cambiar qué.
          </p>
          {error && (
            <p className="alert" role="alert">
              {error}
            </p>
          )}
          <div className="portada-acciones">
            <button className="button primary" disabled={ocupado} onClick={invitado}>
              Entrar como invitado <ArrowRight size={17} />
            </button>
            <button className="button secondary" onClick={crear}>
              Crear una cuenta
            </button>
          </div>
          <p className="portada-nota">
            La cuenta de invitado es de solo lectura y usa datos de ejemplo.
          </p>
        </div>
        <div className="portada-muestra" aria-hidden="true">
          {[
            ["Por hacer", ["Revisar objetivos", "Diseñar experiencia"]],
            ["En progreso", ["Preparar el lanzamiento"]],
            ["Hecho", ["Definir el alcance", "Reunión de inicio"]],
          ].map(([titulo, tarjetas]) => (
            <div key={titulo}>
              <strong>{titulo}</strong>
              {tarjetas.map((t) => (
                <p key={t}>{t}</p>
              ))}
            </div>
          ))}
        </div>
      </section>

      <section className="portada-bloque" aria-labelledby="portada-objetivo">
        <Target size={22} aria-hidden="true" />
        <div>
          <h2 id="portada-objetivo">El objetivo</h2>
          <p>
            Que un equipo vea en un minuto qué está atrasado, quién lo tiene y
            qué falta para cerrar, sin perseguir a nadie por chat.
          </p>
        </div>
      </section>

      <section aria-labelledby="portada-funciones">
        <h2 id="portada-funciones" className="portada-titulo">Qué puedes hacer</h2>
        <ul className="portada-grid">
          {FUNCIONES.map(([Icono, titulo, texto]) => (
            <li key={titulo}>
              <Icono size={20} aria-hidden="true" />
              <h3>{titulo}</h3>
              <p>{texto}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="portada-confianza">
        <h2 id="portada-confianza" className="portada-titulo">
          <ShieldCheck size={22} aria-hidden="true" /> Por qué puedes confiar en los datos
        </h2>
        <ul className="portada-cifras">
          {CONFIANZA.map(([cifra, texto]) => (
            <li key={texto}>
              <strong>{cifra}</strong>
              <span>{texto}</span>
            </li>
          ))}
        </ul>
        <p className="portada-stack">
          <Database size={16} aria-hidden="true" /> React · Express · Prisma · PostgreSQL ·
          pruebas con Jest y despliegue automático en Azure.
        </p>
      </section>

      <footer className="portada-pie">
        Proyecto de Gervasio Torres ·{" "}
        <a href="https://gervasio.sbs/taskflow/">Cómo está hecho</a> ·{" "}
        <a href="https://github.com/Gervasio02/Portafolio/tree/main/taskflow">
          Código
        </a>
      </footer>
    </div>
  );
}
