import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { Admin } from "./Admin.jsx";

afterEach(cleanup);
const person = {
  id: "u1",
  name: "Bruno Salas",
  email: "bruno@example.cl",
  admin: false,
  disabled: false,
  boards: 2,
  owned: 1,
  createdAt: "2026-12-01T12:00:00Z",
  lastLoginAt: null,
};
const client = () => ({
  request: vi.fn(async (path, { method = "GET" } = {}) => {
    if (method !== "GET") return null;
    if (path === "/admin/summary")
      return {
        users: 3,
        disabled: 0,
        admins: 1,
        boards: 2,
        cards: 9,
        sandboxes: 0,
      };
    return { total: 1, page: 1, pages: 1, items: [person] };
  }),
});

test("bloquear una cuenta envía el cambio y lo confirma", async () => {
  const api = client();
  const user = userEvent.setup();
  render(<Admin api={api} user={{ id: "yo", demo: false }} />);
  await user.click(
    await screen.findByRole("button", { name: "Administrar a Bruno Salas" }),
  );
  await user.click(screen.getByRole("button", { name: "Bloquear cuenta" }));
  expect(api.request).toHaveBeenCalledWith("/admin/users/u1", {
    method: "PATCH",
    body: { disabled: true },
  });
  await waitFor(() =>
    expect(screen.getByText(/Cambio aplicado/)).toBeVisible(),
  );
});

test("en la demostración las acciones se ven pero no se pueden aplicar", async () => {
  const user = userEvent.setup();
  render(<Admin api={client()} user={{ id: "yo", demo: true }} />);
  await user.click(
    await screen.findByRole("button", { name: "Administrar a Bruno Salas" }),
  );
  for (const name of [
    "Hacer administrador",
    "Bloquear cuenta",
    "Generar contraseña temporal",
    "Eliminar cuenta",
  ])
    expect(screen.getByRole("button", { name })).toBeDisabled();
});
