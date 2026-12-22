import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { groupBlocks } from "./admin/ScheduleTab";
import { App, safeNext } from "./App";
import { SlotPicker } from "./BookingPage";
import { calendarEvent, isoDay, isoHour, shiftDate, today } from "./format";

const day = shiftDate(today(), 1);
const service = {
  id: 1,
  court_id: 1,
  name: "Cristal",
  description: "Cancha cubierta",
  sport: "padel",
  price: 15000,
  peak_percent: 20,
  active: true,
  court: "Central",
};
const client = {
  id: 1,
  name: "Camila",
  email: "c@example.com",
  role: "client",
};
const owner = { ...client, id: 2, name: "Ana", role: "admin" };
const booking = {
  id: 7,
  service_id: 1,
  service: "Cristal",
  court: "Central",
  price: 18000,
  status: "confirmed",
  starts_at: `${day}T21:00:00Z`,
};
const slots = (hours: number[], available = true) =>
  hours.map((hour) => ({
    hour,
    available,
    status: available ? "available" : "elapsed",
  }));

type Reply = unknown | ((init?: RequestInit) => unknown);
/** API simulada: «MÉTODO /ruta» sin parámetros de consulta. */
function open(
  path: string,
  account: object | null,
  routes: Record<string, Reply>,
) {
  const all: Record<string, Reply> = {
    "GET /auth/session": {
      account,
      demo_available: true,
      demo_expires_at: null,
    },
    "GET /services": [service],
    "GET /availability": [
      { service_id: 1, day, slots: slots([18]), rates: { 18: 18000 } },
    ],
    ...routes,
  };
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${url.replace("/api", "").split("?")[0]}`;
    if (!(key in all)) throw new Error(`Sin respuesta para ${key}`);
    const reply = all[key];
    const value = typeof reply === "function" ? reply(init, url) : reply;
    return value instanceof Response ? value : Response.json(value);
  });
  vi.stubGlobal("fetch", fetch);
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return fetch;
}
const sent = (fetch: ReturnType<typeof open>, url: string) =>
  JSON.parse(
    String(fetch.mock.calls.find((call) => call[0] === url)?.[1]?.body),
  );

describe("Reservar", () => {
  it("solo deja elegir turnos libres", () => {
    const select = vi.fn();
    render(
      <SlotPicker
        selected={null}
        onSelect={select}
        slots={[
          { hour: 8, available: false, status: "blocked" },
          { hour: 9, available: true, status: "available" },
        ]}
      />,
    );
    expect(
      screen.getByRole("button", { name: "08:00 Cerrado" }),
    ).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "09:00 Libre" }));
    expect(select).toHaveBeenCalledWith(9);
  });

  it("va del turno libre de la portada a la reserva confirmada", async () => {
    const fetch = open(`/?dia=${day}`, client, {
      "POST /bookings": () => Response.json(booking, { status: 201 }),
    });
    fireEvent.click(
      await screen.findByRole("link", { name: /18:00, libre, \$18.000/ }),
    );
    const confirm = await screen.findByRole("button", {
      name: "Reservar turno",
    });
    await waitFor(() => expect(confirm).toBeEnabled());
    fireEvent.click(confirm);
    expect(
      await screen.findByRole("heading", { name: "Turno reservado" }),
    ).toBeVisible();
    expect(sent(fetch, "/api/bookings")).toEqual({
      service_id: 1,
      day,
      hour: 18,
      expected_price: 18000,
    });
  });

  it("explica por qué no se pudo reservar", async () => {
    open(`/cancha/1?dia=${day}&hora=18`, client, {
      "POST /bookings": () =>
        Response.json(
          { detail: "Otra persona ya reservó este horario. Elige otro turno." },
          { status: 409 },
        ),
    });
    const confirm = await screen.findByRole("button", {
      name: "Reservar turno",
    });
    await waitFor(() => expect(confirm).toBeEnabled());
    fireEvent.click(confirm);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Otra persona ya reservó este horario",
    );
  });

  it("muestra mañana cuando hoy ya no quedan turnos", async () => {
    open("/", null, {
      "GET /availability": (_: unknown, url: string) =>
        url.includes(day)
          ? [{ service_id: 1, day, slots: slots([9]), rates: { 9: 15000 } }]
          : [
              {
                service_id: 1,
                day: today(),
                slots: slots([9], false),
                rates: {},
              },
            ],
    });
    expect(
      await screen.findByText(/Hoy ya no quedan turnos libres/),
    ).toBeVisible();
    expect(
      await screen.findByRole("link", { name: /09:00, libre/ }),
    ).toBeVisible();
  });

  it("traduce la falta de conexión", async () => {
    vi.stubGlobal("fetch", () =>
      Promise.reject(new TypeError("Failed to fetch")),
    );
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <MemoryRouter>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Revisa tu conexión",
    );
  });
});

describe("Mis reservas", () => {
  it("pide confirmar antes de cancelar y muestra el motivo del recinto", async () => {
    const fetch = open("/reservas", client, {
      "GET /bookings": [
        booking,
        {
          ...booking,
          id: 6,
          status: "cancelled",
          cancelled_by: "venue",
          cancel_reason: "Corte de luz",
        },
      ],
      "DELETE /bookings/7": { ...booking, status: "cancelled" },
    });
    expect(
      await screen.findByText("Cancelada por el recinto: Corte de luz"),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar turno" }));
    const dialog = screen.getByRole("dialog");
    expect(fetch.mock.calls.some((call) => call[1]?.method === "DELETE")).toBe(
      false,
    );
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Cancelar turno" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(fetch).toHaveBeenCalledWith(
      "/api/bookings/7",
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  it("genera el evento de calendario en UTC y escapa los textos", () => {
    const text = calendarEvent({
      ...booking,
      status: "confirmed",
      court: "Norte, sector A",
      starts_at: "2027-01-05T21:00:00Z",
    });
    expect(text).toContain("DTSTART:20270105T210000Z");
    expect(text).toContain("DTEND:20270105T220000Z");
    expect(text).toContain("LOCATION:Norte\\, sector A");
  });
});

describe("Mi recinto", () => {
  // El panel se descarga aparte: se precarga para no depender del tiempo de importación.
  beforeAll(() => import("./admin/AdminPage"));

  it("no muestra el panel a un jugador", async () => {
    const fetch = open("/admin", client, {});
    expect(await screen.findByText(/Tu cuenta es de jugador/)).toBeVisible();
    expect(
      fetch.mock.calls.some((call) => call[0].startsWith("/api/admin")),
    ).toBe(false);
  });

  it("anota una reserva por teléfono desde la agenda", async () => {
    const fetch = open("/admin", owner, {
      "GET /admin/agenda": {
        day,
        courts: [
          {
            id: 1,
            name: "Central",
            active: true,
            cells: [
              { hour: 10, state: "open", past: false },
              {
                hour: 11,
                state: "booked",
                past: false,
                booking: { ...booking, customer: "Matías Soto", contact: null },
              },
            ],
          },
        ],
      },
      "GET /admin/occupancy": {
        scheduled: 2,
        blocked: 0,
        bookable: 2,
        occupied: 1,
        percentage: 50,
      },
      "GET /admin/services": [service],
      "POST /admin/bookings": () => Response.json({}, { status: 201 }),
    });
    expect(
      await screen.findByRole("button", { name: /11:00 ?Matías Soto/ }),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /10:00 ?Libre/ }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Nombre de quien reserva"), {
      target: { value: "Rodrigo" },
    });
    // Los navegadores compilan `pattern` con el modificador «v».
    const phone = within(dialog).getByLabelText("Teléfono (opcional)");
    const pattern = new RegExp(`^(?:${phone.getAttribute("pattern")})$`, "v");
    expect(pattern.test("+56 (9) 5555-0102")).toBe(true);
    expect(pattern.test("sin fono")).toBe(false);
    const save = within(dialog)
      .getAllByRole("button", { name: "Anotar reserva" })
      .at(-1)!;
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(sent(fetch, "/api/admin/bookings")).toMatchObject({
      service_id: 1,
      hour: 10,
      customer_name: "Rodrigo",
      customer_phone: null,
    });
  });

  it("ofrece el recinto de prueba también al ingresar", async () => {
    const fetch = open("/ingresar", null, {
      "POST /demo": () => Response.json(client, { status: 201 }),
    });
    fireEvent.click(
      await screen.findByRole("button", { name: "Probar como jugador" }),
    );
    await waitFor(() =>
      expect(sent(fetch, "/api/demo")).toEqual({ role: "client" }),
    );
  });

  it("une cierres seguidos con el mismo motivo", () => {
    const at = (id: number, hour: number, reason: string) => ({
      id,
      reason,
      starts_at: `2027-01-05T${hour}:00:00Z`,
    });
    const groups = groupBlocks([
      at(1, 12, "Torneo"),
      at(2, 13, "Torneo"),
      at(3, 14, "Lluvia"),
      at(4, 16, "Lluvia"),
    ]);
    expect(groups.map((group) => group.blocks.length)).toEqual([2, 1, 1]);
  });
});

describe("Utilidades", () => {
  it("usa siempre la hora de Santiago", () => {
    // Verano (UTC-3) e invierno (UTC-4); a las 21:30 chilenas en UTC ya es otro día.
    expect(isoHour("2027-01-05T21:00:00Z")).toBe(18);
    expect(isoHour("2027-07-05T22:00:00Z")).toBe(18);
    expect(isoDay("2027-01-06T00:30:00Z")).toBe("2027-01-05");
  });

  it("solo vuelve a rutas internas después de ingresar", () => {
    expect(safeNext("/reservas")).toBe("/reservas");
    for (const bad of [null, "//evil.example", "/\\evil.example", "https://x"])
      expect(safeNext(bad)).toBeNull();
  });
});
