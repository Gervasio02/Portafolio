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
  const administrar = vi.fn();
  render(
    <Portada
      invitado={invitado}
      entrar={entrar}
      crear={crear}
      administrar={administrar}
    />,
  );
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
    "¿Llegamos a la entrega del viernes?",
  );
  expect(screen.getByText(/es la pizarra de un equipo/)).toBeVisible();
  expect(
    screen.getByText(/nadie más la ve y se borra a las 24 horas/),
  ).toBeInTheDocument();
  await user.click(
    screen.getByRole("button", { name: /Entrar como invitado/ }),
  );
  await user.click(screen.getByRole("button", { name: "Crear una cuenta" }));
  await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));
  await user.click(
    screen.getByRole("button", { name: "Ver el panel de administración" }),
  );
  expect(administrar).toHaveBeenCalledOnce();
  expect(invitado).toHaveBeenCalledOnce();
  expect(crear).toHaveBeenCalledOnce();
  expect(entrar).toHaveBeenCalledOnce();
});

test("la pizarra de la portada responde a lo que se mueve", async () => {
  const user = userEvent.setup();
  render(<Portada />);
  const pasar = (papel, dia) =>
    user.click(
      screen.getByRole("button", { name: `Pasar «${papel}» a ${dia}` }),
    );
  expect(screen.getByText(/Así como está, no/)).toBeVisible();
  // Hoy ya tiene dos papeles: no cabe otro hasta mover uno.
  await pasar("Probar el pago", "hoy, miércoles");
  expect(screen.getByText(/Hoy ya tiene dos/)).toBeVisible();
  expect(screen.getByText(/Así como está, no/)).toBeVisible();
  await pasar("Corregir textos", "jueves");
  await pasar("Probar el pago", "hoy, miércoles");
  expect(screen.getByText(/Sí. Todo queda listo/)).toBeVisible();
  expect(screen.getByText("Nada atrasado")).toBeVisible();
  await pasar("Cargar precios", "viernes");
  expect(screen.getByText(/Muy justo/)).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Volver al comienzo" }));
  expect(screen.getByText(/Así como está, no/)).toBeVisible();
});
