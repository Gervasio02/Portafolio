import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { ContextoGuia } from "./guia-contexto.js";
import { Bandeja, BotonGuia, GUIAS, useGuia } from "./guia.jsx";
import { Modal } from "./ui.jsx";

const visitante = { id: "v1", demo: true, readOnly: false, admin: false };
let guia;
function Pizarra({ user = visitante, dialogo = false }) {
  const [enDialogo, setEnDialogo] = useState(null);
  guia = useGuia(user);
  return (
    <ContextoGuia.Provider value={{ anotar: guia.anotar, enDialogo }}>
      <nav>
        <a href="#/">La semana</a>
      </nav>
      <BotonGuia guia={guia} />
      <button className="atrasada">Tarjeta con responsable</button>
      <button className="atrasada" data-guia="sin-dueno">
        Tarjeta sin responsable
      </button>
      {dialogo && (
        <Modal title="Tarjeta" close={() => {}}>
          <select name="assigneeId" aria-label="Responsable" />
        </Modal>
      )}
      <Bandeja guia={guia} elDialogo={setEnDialogo} />
    </ContextoGuia.Provider>
  );
}
const anotar = (evento, extra) => act(() => guia.anotar(evento, extra));

beforeEach(() => localStorage.clear());
afterEach(cleanup);

test("la guía se ofrece, no se impone, y después se retoma desde «Guía»", async () => {
  const user = userEvent.setup();
  render(<Pizarra />);
  expect(screen.getByText(GUIAS.USER.oferta)).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Ahora no" }));
  expect(screen.queryByRole("complementary", { name: "Guía" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Guía: empezar" }));
  expect(screen.getByText("Paso 1 de 6")).toBeVisible();
});

test("avanza solo cuando la persona hace la acción de ese paso", async () => {
  const user = userEvent.setup();
  render(<Pizarra />);
  await user.click(screen.getByRole("button", { name: "Empezar la guía" }));
  anotar("termina");
  expect(screen.getByText("Paso 1 de 6")).toBeVisible();
  anotar("abre-atrasada", { tarjeta: "c1" });
  expect(
    screen.getByRole("heading", { name: "Dale un responsable" }),
  ).toBeVisible();
  for (const evento of ["asigna", "empieza", "limite", "termina", "semana"])
    anotar(evento);
  expect(screen.getByText(GUIAS.USER.final)).toBeVisible();
  expect(screen.getByRole("button", { name: "Guía: repetir" })).toBeVisible();
});

test("«Ya lo hice» sirve de salida y el avance queda guardado", async () => {
  const user = userEvent.setup();
  const { unmount } = render(<Pizarra />);
  await user.click(screen.getByRole("button", { name: "Empezar la guía" }));
  await user.click(screen.getByRole("button", { name: "Ya lo hice" }));
  await user.click(screen.getByRole("button", { name: "Seguir después" }));
  unmount();
  render(<Pizarra />);
  await user.click(
    screen.getByRole("button", { name: "Guía: seguir en el paso 2" }),
  );
  expect(screen.getByText("Paso 2 de 6")).toBeVisible();
  // Otra copia de la demostración parte desde el comienzo.
  cleanup();
  render(<Pizarra user={{ ...visitante, id: "v2" }} />);
  expect(screen.getByText(GUIAS.USER.oferta)).toBeVisible();
});

test("señala el control exacto y lleva el foco hasta él", async () => {
  const user = userEvent.setup();
  render(<Pizarra />);
  await user.click(screen.getByRole("button", { name: "Empezar la guía" }));
  const blanco = screen.getByRole("button", {
    name: "Tarjeta sin responsable",
  });
  expect(blanco).toHaveAttribute("data-guia-foco");
  await user.click(screen.getByRole("button", { name: "Muéstrame dónde" }));
  expect(blanco).toHaveFocus();
  await user.click(screen.getByRole("button", { name: "Seguir después" }));
  expect(blanco).not.toHaveAttribute("data-guia-foco");
});

test("dentro de un diálogo el paso se muestra en el mismo diálogo", async () => {
  const user = userEvent.setup();
  const { rerender } = render(<Pizarra />);
  await user.click(screen.getByRole("button", { name: "Empezar la guía" }));
  anotar("abre-atrasada", { tarjeta: "c1" });
  rerender(<Pizarra dialogo />);
  const dialogo = screen.getByRole("dialog");
  expect(dialogo).toHaveTextContent("Paso 2 de 6");
  await waitFor(() =>
    expect(screen.getByLabelText("Responsable")).toHaveAttribute(
      "data-guia-foco",
    ),
  );
});

test("la administración tiene su propio recorrido y una cuenta real ninguno", () => {
  render(<Pizarra user={{ ...visitante, admin: true }} />);
  expect(screen.getByText(GUIAS.ADMIN.oferta)).toBeVisible();
  cleanup();
  render(<Pizarra user={{ id: "r1", demo: false }} />);
  expect(screen.queryByRole("complementary", { name: "Guía" })).toBeNull();
});

test("cada guía tiene de 4 a 7 pasos con qué hacer, por qué y un control", () => {
  for (const { pasos } of Object.values(GUIAS)) {
    expect(pasos.length).toBeGreaterThanOrEqual(4);
    expect(pasos.length).toBeLessThanOrEqual(7);
    for (const paso of pasos) {
      expect(paso.hacer && paso.porque && paso.evento).toBeTruthy();
      expect(paso.blancos({}).length).toBeGreaterThan(0);
    }
  }
});
