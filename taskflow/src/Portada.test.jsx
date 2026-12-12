import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { Portada } from "./Portada.jsx";

afterEach(cleanup);

test("la portada explica el producto y ofrece entrar como invitado", async () => {
  const user = userEvent.setup();
  const invitado = vi.fn();
  const entrar = vi.fn();
  const crear = vi.fn();
  render(<Portada invitado={invitado} entrar={entrar} crear={crear} />);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("bloquear una entrega");
  expect(screen.getByRole("heading", { name: "El objetivo" })).toBeInTheDocument();
  expect(screen.getByText("98,9 %")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: /Entrar como invitado/ }));
  await user.click(screen.getByRole("button", { name: "Crear una cuenta" }));
  await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));
  expect(invitado).toHaveBeenCalledOnce();
  expect(crear).toHaveBeenCalledOnce();
  expect(entrar).toHaveBeenCalledOnce();
});
