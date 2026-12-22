import { useState } from "react";
import {
  CalendarDays,
  ChevronRight,
  Gauge,
  GripVertical,
  Plus,
  TimerOff,
} from "lucide-react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Avatar, Modal, displayDate, dueState, priorities } from "./ui.jsx";

const plain = (text) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es");

export function filterCards(cards, search, priority, assignee = "") {
  const query = plain(search.trim());
  return cards.filter(
    (card) =>
      (!priority || card.priority === priority) &&
      (!assignee || (card.assigneeId ?? "none") === assignee) &&
      (!query ||
        [card.title, card.description, ...card.labels].some((field) =>
          plain(field).includes(query),
        )),
  );
}

// Reproduce en pantalla lo que hará el servidor, para que la tarjeta no
// vuelva a su lugar anterior mientras se guarda.
export function moveCard(columns, cardId, columnId, beforeId) {
  const card = columns
    .flatMap((column) => column.cards)
    .find(({ id }) => id === cardId);
  return columns.map((column) => {
    const cards = column.cards.filter(({ id }) => id !== cardId);
    if (column.id === columnId) {
      const index = beforeId
        ? cards.findIndex(({ id }) => id === beforeId)
        : cards.length;
      cards.splice(index < 0 ? cards.length : index, 0, { ...card, columnId });
    }
    return { ...column, cards };
  });
}

function Card({ card, edit, draggable, closed, person, next, advance, busy }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: card.id,
    data: { columnId: card.columnId, title: card.title },
    disabled: !draggable,
  });
  const due = card.dueAt && !closed ? dueState(card.dueAt) : null;
  const slaLate =
    card.slaDueAt &&
    (closed
      ? card.completedAt && card.completedAt > card.slaDueAt
      : new Date(card.slaDueAt) < new Date());
  return (
    <article
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`task-card tab-${card.priority.toLowerCase()}${isDragging ? " dragging" : ""}`}
    >
      <div className="task-top">
        <span className="priority">
          <span className="sr-only">Prioridad </span>
          {priorities[card.priority]}
        </span>
        {draggable && (
          <button
            className="icon drag"
            type="button"
            {...attributes}
            {...listeners}
            aria-label={`Arrastrar ${card.title}`}
          >
            <GripVertical size={17} />
          </button>
        )}
      </div>
      <button type="button" className="task-title" onClick={edit}>
        {card.title}
      </button>
      {card.description && <p className="card-desc">{card.description}</p>}
      {card.labels.length > 0 && (
        <ul className="tags" aria-label="Etiquetas">
          {card.labels.map((label) => (
            <li key={label}>{label}</li>
          ))}
        </ul>
      )}
      {slaLate && (
        <p className="card-line late">
          <TimerOff size={14} aria-hidden="true" />
          {closed ? "Cerrada fuera de SLA" : "SLA vencido"}
        </p>
      )}
      <div className="card-foot">
        {card.dueAt && (
          <p className={`card-line${due ? ` ${due.tone}` : ""}`}>
            <CalendarDays size={14} aria-hidden="true" />
            {due ? due.text : displayDate(card.dueAt)}
          </p>
        )}
        {person && (
          <>
            <Avatar name={person.name} />
            <span className="sr-only">Responsable: {person.name}</span>
          </>
        )}
        {next && (
          <button
            type="button"
            className="icon advance"
            disabled={busy}
            title={`Pasar a ${next.title}`}
            aria-label={`Pasar «${card.title}» a ${next.title}`}
            onClick={advance}
          >
            <ChevronRight size={18} />
          </button>
        )}
      </div>
    </article>
  );
}

function Column({
  column,
  next,
  filters,
  editable,
  members,
  newCard,
  editCard,
  configureWip,
  move,
  busy,
}) {
  const visible = filterCards(
    column.cards,
    filters.search,
    filters.priority,
    filters.assignee,
  );
  const filtering = Boolean(
    filters.search.trim() || filters.priority || filters.assignee,
  );
  const draggable = editable && !filtering;
  const { setNodeRef, isOver } = useDroppable({
    id: column.id,
    data: { columnId: column.id, title: column.title },
    disabled: !draggable,
  });
  const full = column.wipLimit && column.cards.length >= column.wipLimit;
  return (
    <section
      ref={setNodeRef}
      className={`board-column col-${column.position}${isOver ? " is-over" : ""}`}
      aria-label={column.title}
    >
      <header className="column-head">
        <h2>{column.title}</h2>
        <span className={`count${full ? " full" : ""}`}>
          {column.wipLimit
            ? `${column.cards.length} de ${column.wipLimit}`
            : column.cards.length}
        </span>
        {configureWip && (
          <button
            type="button"
            className="icon"
            title="Límite de tarjetas"
            aria-label={`Límite de tarjetas en ${column.title}`}
            onClick={configureWip}
          >
            <Gauge size={17} />
          </button>
        )}
      </header>
      <SortableContext
        items={visible.map(({ id }) => id)}
        strategy={verticalListSortingStrategy}
      >
        <div className="column-cards">
          {visible.map((card) => (
            <Card
              key={card.id}
              card={card}
              closed={column.position === 2}
              person={members.find(({ id }) => id === card.assigneeId)}
              draggable={draggable}
              busy={busy}
              next={editable ? next : null}
              advance={() => move(card.id, next.id)}
              edit={() => editCard(card)}
            />
          ))}
          {!visible.length && (
            <p className="empty-col">
              {column.cards.length
                ? "Ninguna tarjeta coincide con los filtros."
                : editable
                  ? "Sin tarjetas. Arrastra una hasta aquí o añade otra."
                  : "Sin tarjetas."}
            </p>
          )}
        </div>
      </SortableContext>
      {editable && (
        <button type="button" className="column-add" onClick={newCard}>
          <Plus size={16} /> Añadir tarjeta
          <span className="sr-only"> en {column.title}</span>
        </button>
      )}
    </section>
  );
}

const instructions = {
  draggable:
    "Presiona espacio para tomar la tarjeta, muévela con las flechas y presiona espacio otra vez para soltarla. Escape cancela.",
};
const place = (over) => over?.data.current?.title ?? "ese lugar";
const announcements = {
  onDragStart: ({ active }) => `Tomaste «${active.data.current?.title}».`,
  onDragOver: ({ active, over }) =>
    over
      ? `«${active.data.current?.title}» está sobre ${place(over)}.`
      : "Fuera del tablero.",
  onDragEnd: ({ active, over }) =>
    over
      ? `Soltaste «${active.data.current?.title}» en ${place(over)}.`
      : "La tarjeta volvió a su lugar.",
  onDragCancel: () => "Movimiento cancelado.",
};

export function BoardColumns({
  board,
  filters,
  editable,
  busy,
  move,
  newCard,
  editCard,
  configureWip,
  setDragging,
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      accessibility={{
        screenReaderInstructions: instructions,
        announcements,
      }}
      onDragStart={() => setDragging(true)}
      onDragCancel={() => setDragging(false)}
      onDragEnd={({ active, over }) => {
        setDragging(false);
        const columnId = over?.data.current?.columnId;
        if (!columnId || active.id === over.id || busy) return;
        const destination = board.columns.find(
          (column) => column.id === columnId,
        ).cards;
        const from = destination.findIndex((card) => card.id === active.id);
        const to = destination.findIndex((card) => card.id === over.id);
        const beforeId =
          to < 0
            ? null
            : from >= 0 && from < to
              ? (destination[to + 1]?.id ?? null)
              : over.id;
        move(active.id, columnId, beforeId);
      }}
    >
      <div className="board-columns">
        {board.columns.map((column, index) => (
          <Column
            key={column.id}
            column={column}
            next={board.columns[index + 1]}
            filters={filters}
            editable={editable}
            members={board.members}
            busy={busy}
            move={move}
            newCard={() => newCard(column)}
            editCard={editCard}
            configureWip={
              board.role === "OWNER" ? () => configureWip(column) : null
            }
          />
        ))}
      </div>
    </DndContext>
  );
}

export function WipDialog({ column, submit, close, busy, error }) {
  const [value, setValue] = useState(column.wipLimit ?? "");
  return (
    <Modal title={`Límite de «${column.title}»`} close={close} error={error}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit(value === "" ? null : Number(value));
        }}
      >
        <p>
          Al llegar al límite, nadie puede sumar tarjetas a la columna hasta
          terminar o mover una. Ayuda a cerrar trabajo antes de empezar otro.
        </p>
        <div className="field">
          <label>
            Máximo de tarjetas
            <input
              type="number"
              min={Math.max(1, column.cards.length)}
              max="10000"
              value={value}
              placeholder="Sin límite"
              aria-describedby="wip-hint"
              onChange={(event) => setValue(event.target.value)}
            />
          </label>
          <span className="hint" id="wip-hint">
            Ahora hay {column.cards.length}. Déjalo vacío para no limitar.
          </span>
        </div>
        <div className="modal-actions">
          <button className="button primary" disabled={busy}>
            Guardar límite
          </button>
        </div>
      </form>
    </Modal>
  );
}
