import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { BoardColumns } from "./Board.jsx";
import { attentionState, lapso } from "./ui.jsx";

afterEach(cleanup);
const card = (id, columnId, extra) => ({
  id,
  columnId,
  title: `Tarjeta ${id}`,
  description: "",
  labels: [],
  priority: "LOW",
  assigneeId: null,
  ...extra,
});
const board = (doing) => ({
  role: "OWNER",
  members: [{ id: "ana", name: "Ana Fuentes" }],
  columns: [
    {
      id: "a",
      title: "Por hacer",
      position: 0,
      wipLimit: null,
      cards: [card("1", "a", { assigneeId: "ana" })],
    },
    { id: "b", title: "En progreso", position: 1, wipLimit: 3, cards: doing },
    { id: "c", title: "Hecho", position: 2, wipLimit: null, cards: [] },
  ],
});
const show = (value, move = vi.fn()) => {
  render(
    <BoardColumns
      board={value}
      filters={{ search: "", priority: "", assignee: "" }}
      editable
      move={move}
      newCard={() => {}}
      editCard={() => {}}
      configureWip={() => {}}
      setDragging={() => {}}
    />,
  );
  return within(screen.getByRole("region", { name: "En progreso" }));
};

test("el límite se ve como espacios libres y se acaba al llenarse", () => {
  const free = show(board([card("2", "b")]));
  expect(free.getAllByText("Espacio libre")).toHaveLength(2);
  expect(free.getByText("1 de 3")).toBeVisible();
  cleanup();
  const full = show(board([card("2", "b"), card("3", "b"), card("4", "b")]));
  expect(full.queryByText("Espacio libre")).toBeNull();
  expect(full.getByText(/No cabe otra/)).toBeVisible();
});

test("cada tarjeta muestra a su responsable y se puede pasar sin arrastrar", async () => {
  const move = vi.fn();
  show(board([card("2", "b")]), move);
  expect(screen.getByText("Ana Fuentes")).toBeVisible();
  expect(screen.getByText("Sin responsable")).toBeVisible();
  await userEvent.click(
    screen.getByRole("button", { name: "Pasar «Tarjeta 1» a En progreso" }),
  );
  expect(move).toHaveBeenCalledWith("1", "b");
});

test("el plazo de atención dice cuánto queda o cuánto se pasó", () => {
  const now = new Date("2026-12-26T12:00:00Z");
  const at = (slaDueAt, closed, completedAt) =>
    attentionState({ slaDueAt, completedAt }, closed, now);
  expect(at("2026-12-26T17:00:00Z")).toEqual({
    tone: "today",
    text: "Le quedan 5 horas",
  });
  expect(at("2026-12-26T13:00:00Z").text).toBe("Le queda 1 hora");
  expect(at("2026-12-23T12:00:00Z")).toEqual({
    tone: "late",
    text: "Se pasó del plazo hace 3 días",
  });
  expect(at("2026-12-23T12:00:00Z", true, "2026-12-24T12:00:00Z").text).toBe(
    "Se terminó fuera de plazo",
  );
  expect(at("2026-12-25T12:00:00Z", true, "2026-12-24T12:00:00Z")).toBeNull();
  expect(at(null)).toBeNull();
  expect(lapso(20 * 60000)).toBe("20 minutos");
});
