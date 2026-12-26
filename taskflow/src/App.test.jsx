import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { AuthPage, filterCards, parseRoute } from "./App.jsx";
import { moveCard } from "./Board.jsx";
import { cardChanges } from "./CardDialog.jsx";
import { dueState } from "./ui.jsx";

afterEach(cleanup);

test("una persona nueva puede elegir registro y enviar sus datos", async () => {
  const user = userEvent.setup();
  const signIn = vi.fn().mockResolvedValue(undefined);
  render(<AuthPage signIn={signIn} />);
  await user.click(screen.getByRole("button", { name: "Crear una cuenta" }));
  await user.type(screen.getByLabelText("Nombre"), "Ana Pérez");
  await user.type(screen.getByLabelText("Correo"), "ana@example.cl");
  await user.type(screen.getByLabelText("Contraseña"), "una-clave-larga");
  await user.click(
    screen.getByRole("button", { name: "Crear cuenta", exact: true }),
  );
  expect(signIn).toHaveBeenCalledWith("register", {
    name: "Ana Pérez",
    email: "ana@example.cl",
    password: "una-clave-larga",
  });
});

test("muestra el error comunicado por la API de sesión", async () => {
  const user = userEvent.setup();
  render(
    <AuthPage
      signIn={vi
        .fn()
        .mockRejectedValue(new Error("No se pudo iniciar sesión."))}
    />,
  );
  await user.type(screen.getByLabelText("Correo"), "ana@example.cl");
  await user.type(screen.getByLabelText("Contraseña"), "una-clave-larga");
  await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "No se pudo iniciar sesión.",
  );
});

test("el ingreso muestra los usuarios de demostración y abren su rol", async () => {
  const user = userEvent.setup();
  const signIn = vi.fn().mockResolvedValue(undefined);
  const demo = vi.fn().mockResolvedValue(undefined);
  render(<AuthPage signIn={signIn} demo={demo} />);
  await user.click(
    screen.getByRole("button", { name: "Entrar como administrador" }),
  );
  expect(demo).toHaveBeenLastCalledWith("ADMIN");
  // Escribir el usuario y la clave en el formulario hace lo mismo.
  expect(screen.getByText("equipo@taskflow.test")).toBeVisible();
  await user.type(screen.getByLabelText("Correo"), "equipo@taskflow.test");
  await user.type(screen.getByLabelText("Contraseña"), "Equipo.Demo2026");
  await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));
  expect(demo).toHaveBeenLastCalledWith("USER");
  expect(signIn).not.toHaveBeenCalled();
});

test("una invitación pendiente no ofrece usuarios de demostración", () => {
  render(<AuthPage signIn={vi.fn()} demo={vi.fn()} pendingInvitation="x" />);
  expect(screen.queryByText("Usuarios de demostración")).toBeNull();
});

test("filtra texto y prioridad de forma combinada", () => {
  const a = {
    title: "Diseñar",
    description: "Una guía",
    labels: ["Móvil"],
    priority: "HIGH",
  };
  const b = {
    title: "Revisar",
    description: "Probar diseño",
    labels: ["Móvil"],
    priority: "LOW",
  };
  expect(filterCards([a, b], "  MÓVIL ", "HIGH")).toEqual([a]);
  expect(filterCards([a, b], "Revisar", "")).toEqual([b]);
  expect(filterCards([a, b], "oficina", "")).toEqual([]);
});

test("la búsqueda ignora tildes y se combina con el responsable", () => {
  const card = {
    title: "Diseño móvil",
    description: "",
    labels: [],
    priority: "LOW",
    assigneeId: "ana",
  };
  const free = { ...card, assigneeId: null };
  expect(filterCards([card, free], "diseno MOVIL", "", "ana")).toEqual([card]);
  expect(filterCards([card, free], "", "", "none")).toEqual([free]);
});

test("al guardar una tarjeta solo se envían los campos modificados", () => {
  const card = {
    title: "Uno",
    description: "",
    priority: "LOW",
    dueAt: "2026-12-24T00:00:00.000Z",
    labels: ["A"],
    columnId: "c",
    assigneeId: null,
    createdAt: "2026-12-20T00:00:00.000Z",
    slaDueAt: "2026-12-22T00:00:00.000Z",
  };
  const same = {
    title: "Uno",
    description: "",
    priority: "LOW",
    dueAt: "2026-12-24",
    labels: ["A"],
    columnId: "c",
    assigneeId: null,
    slaHours: 48,
  };
  expect(cardChanges(card, same)).toEqual({});
  expect(
    cardChanges(card, { ...same, dueAt: null, labels: ["A", "B"] }),
  ).toEqual({ dueAt: null, labels: ["A", "B"] });
});

test("mover una tarjeta en pantalla replica el orden del servidor", () => {
  const columns = [
    {
      id: "a",
      cards: [
        { id: "1", columnId: "a" },
        { id: "2", columnId: "a" },
      ],
    },
    { id: "b", cards: [{ id: "3", columnId: "b" }] },
  ];
  const ids = (result) => result.map(({ cards }) => cards.map(({ id }) => id));
  expect(ids(moveCard(columns, "1", "b", "3"))).toEqual([["2"], ["1", "3"]]);
  expect(ids(moveCard(columns, "1", "a", null))).toEqual([["2", "1"], ["3"]]);
  expect(moveCard(columns, "1", "b", null)[1].cards[1].columnId).toBe("b");
});

test("el plazo se explica con palabras según el día local", () => {
  const now = new Date(2026, 11, 21, 23, 30);
  const at = (day) => dueState(`2026-12-${day}T00:00:00.000Z`, now);
  expect(at("20")).toEqual({ tone: "late", text: "Venció hace 1 día" });
  expect(at("21").text).toBe("Vence hoy");
  expect(at("22").text).toBe("Vence mañana");
  expect(at("28").tone).toBe("later");
});

test("la dirección identifica la vista, el tablero y la tarjeta", () => {
  expect(parseRoute("")).toEqual({ name: "control" });
  expect(parseRoute("#/administracion")).toEqual({ name: "admin" });
  expect(parseRoute("#/tablero/x/tarjeta/y")).toEqual({
    name: "board",
    id: "x",
    card: "y",
  });
});
