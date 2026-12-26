import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  DndContext,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { EnlacePortafolio, Logo } from "./ui.jsx";
import "./portada.css";

// Un caso en miniatura: es miércoles, el viernes se publica un sitio y probar
// el pago quedó atrás. Cada día tiene dos espacios, como el límite de un tablero.
const DIAS = [
  { id: "antes", nombre: "Atrasado" },
  { id: "miercoles", nombre: "Hoy, miércoles", cabe: 2, el: "Hoy" },
  { id: "jueves", nombre: "Jueves", cabe: 2, el: "El jueves" },
  { id: "viernes", nombre: "Viernes", cabe: 2, el: "El viernes" },
];
const PAPELES = [
  { id: "pago", titulo: "Probar el pago", quien: "Carla", dia: "antes" },
  { id: "video", titulo: "Grabar el video", quien: "Bruno", dia: "miercoles" },
  { id: "textos", titulo: "Corregir textos", quien: "Ana", dia: "miercoles" },
  { id: "precios", titulo: "Cargar precios", quien: "Ana", dia: "jueves" },
  {
    id: "sitio",
    titulo: "Publicar el sitio",
    quien: "Todo el equipo",
    dia: "viernes",
    fijo: true,
  },
];

export function pronostico(papeles) {
  const pago = papeles.find(({ id }) => id === "pago");
  const ultimo = papeles.find(({ dia, fijo }) => dia === "viernes" && !fijo);
  if (pago.dia === "antes")
    return {
      tono: "no",
      texto:
        "Así como está, no. Probar el pago era para el lunes y sigue sin día.",
    };
  if (ultimo)
    return {
      tono: "justo",
      texto: `Muy justo. «${ultimo.titulo}» quedó para el mismo día en que se publica.`,
    };
  return {
    tono: "si",
    texto: "Sí. Todo queda listo antes del viernes.",
  };
}

function Papel({ papel, mover }) {
  const { setNodeRef, listeners, transform, isDragging } = useDraggable({
    id: papel.id,
    disabled: papel.fijo,
  });
  const lugar = DIAS.findIndex(({ id }) => id === papel.dia);
  const antes = lugar > 1 ? DIAS[lugar - 1] : null;
  const despues = DIAS[lugar + 1];
  const boton = (dia, Icono, lado) => (
    <button
      type="button"
      className={`icon ${lado}`}
      aria-label={`Pasar «${papel.titulo}» a ${dia.nombre.toLowerCase()}`}
      title={`Pasar a ${dia.nombre.toLowerCase()}`}
      onClick={() => mover(papel.id, dia.id)}
    >
      <Icono size={20} />
    </button>
  );
  return (
    <li
      ref={setNodeRef}
      {...listeners}
      className={`papel${papel.dia === "antes" ? " atrasada" : ""}${papel.fijo ? " fijo" : ""}${isDragging ? " dragging" : ""}`}
      style={
        transform
          ? { transform: `translate(${transform.x}px, ${transform.y}px)` }
          : undefined
      }
    >
      <strong>{papel.titulo}</strong>
      {papel.dia === "antes" && <span className="se-paso">Era el lunes</span>}
      <div className="papel-pie">
        <span className="quien">{papel.quien}</span>
        {!papel.fijo && (
          <span className="papel-mover">
            {antes && boton(antes, ChevronLeft, "atras")}
            {despues && boton(despues, ChevronRight, "adelante")}
          </span>
        )}
      </div>
    </li>
  );
}

function Dia({ dia, papeles, mover }) {
  const { setNodeRef, isOver } = useDroppable({
    id: dia.id,
    disabled: !dia.cabe,
  });
  const libres = dia.cabe ? Math.max(0, dia.cabe - papeles.length) : 0;
  return (
    <li
      ref={setNodeRef}
      className={`${dia.cabe ? "" : "atrasadas"}${dia.id === "miercoles" ? "is-today" : ""}${isOver ? " is-over" : ""}`}
    >
      <h2>{dia.nombre}</h2>
      <ul>
        {papeles.map((papel) => (
          <Papel key={papel.id} papel={papel} mover={mover} />
        ))}
        {Array.from({ length: libres }, (_, index) => (
          <li key={index} className="espacio">
            Espacio libre
          </li>
        ))}
      </ul>
      {!dia.cabe && !papeles.length && <p>Nada atrasado</p>}
    </li>
  );
}

export function Portada({
  entrar,
  crear,
  invitado,
  administrar,
  ocupado,
  error,
}) {
  const [papeles, setPapeles] = useState(PAPELES);
  const [choque, setChoque] = useState("");
  const sensores = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );
  const { tono, texto } = pronostico(papeles);
  function mover(id, destino) {
    const dia = DIAS.find((item) => item.id === destino);
    const papel = papeles.find((item) => item.id === id);
    if (!dia?.cabe || papel.dia === destino) return;
    if (papeles.filter((item) => item.dia === destino).length >= dia.cabe) {
      setChoque(
        `${dia.el} ya tiene dos. Pasa una a otro día para hacer espacio.`,
      );
      return;
    }
    setChoque("");
    setPapeles([
      ...papeles.filter((item) => item !== papel),
      { ...papel, dia: destino },
    ]);
  }
  return (
    <div className="portada">
      <header className="riel">
        <Logo />
        <EnlacePortafolio className="solo-ancho" />
        <button className="button secondary" onClick={entrar}>
          Iniciar sesión
        </button>
      </header>
      <main>
        <section className="portada-pizarra" aria-labelledby="portada-titulo">
          <div className="portada-pregunta">
            <h1 id="portada-titulo">¿Llegamos a la entrega del viernes?</h1>
            <p className={`respuesta ${tono}`} role="status">
              {texto}
            </p>
          </div>
          <DndContext
            sensors={sensores}
            onDragEnd={({ active, over }) => over && mover(active.id, over.id)}
          >
            <div className="week">
              <ol>
                {DIAS.map((dia) => (
                  <Dia
                    key={dia.id}
                    dia={dia}
                    papeles={papeles.filter((papel) => papel.dia === dia.id)}
                    mover={mover}
                  />
                ))}
              </ol>
            </div>
          </DndContext>
          <div className="portada-nota">
            <p role="status">
              {choque || "Mueve los papeles: en cada día caben dos."}
            </p>
            {papeles !== PAPELES && (
              <button
                type="button"
                className="link"
                onClick={() => {
                  setPapeles(PAPELES);
                  setChoque("");
                }}
              >
                Volver al comienzo
              </button>
            )}
          </div>
        </section>
        <section className="portada-bandeja" aria-label="Entrar a TaskFlow">
          <div>
            <p>
              TaskFlow es la pizarra de un equipo con entregas: muestra qué se
              atrasó, quién lo tiene y cuánto trabajo cabe.
            </p>
            <p className="hint">
              Como invitado recibes tu propia copia con datos ficticios: nadie
              más la ve y se borra a las 24 horas.
            </p>
            {error && (
              <p className="alert" role="alert">
                {error}
              </p>
            )}
          </div>
          <div className="portada-acciones">
            <button
              className="button primary"
              disabled={ocupado}
              onClick={invitado}
            >
              {ocupado ? "Preparando tu pizarra…" : "Entrar como invitado"}
            </button>
            <button
              className="button secondary"
              disabled={ocupado}
              onClick={administrar}
            >
              Ver el panel de administración
            </button>
            <button className="link" onClick={crear}>
              Crear una cuenta
            </button>
          </div>
        </section>
      </main>
      <footer className="portada-pie">
        <p>
          Proyecto de Gervasio Torres, hecho con React, Express, Prisma y
          PostgreSQL.
        </p>
        <EnlacePortafolio />
        <a href="https://gervasio.sbs/taskflow/">Cómo está hecho</a>
        <a href="https://github.com/Gervasio02/Portafolio/tree/main/taskflow">
          Código
        </a>
      </footer>
    </div>
  );
}
