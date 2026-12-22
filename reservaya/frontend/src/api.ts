export type Role = "client" | "admin";
export type Account = { id: number; name: string; email: string; role: Role };
export type SessionInfo = {
  account: Account | null;
  demo_available: boolean;
  demo_expires_at: string | null;
};
export type Sport = "futbol" | "padel" | "tenis";
export type ServiceData = {
  court_id: number;
  name: string;
  description: string;
  sport: Sport;
  price: number;
  peak_percent: number;
  active: boolean;
};
export type Service = ServiceData & { id: number; court: string };
export type Booking = {
  id: number;
  service_id: number;
  service: string;
  court: string;
  starts_at: string;
  price: number;
  status: "confirmed" | "cancelled";
  cancelled_by?: "client" | "venue" | null;
  cancel_reason?: string | null;
};
export type AdminBooking = Booking & {
  court_id: number;
  created_at: string;
  customer: string;
  contact: string | null;
  walk_in: boolean;
};
export type SlotStatus = "available" | "booked" | "blocked" | "elapsed";
export type Slot = { hour: number; available: boolean; status: SlotStatus };
export type Availability = {
  service_id: number;
  day: string;
  slots: Slot[];
  rates: Record<number, number>;
};
export type Court = {
  id: number;
  name: string;
  active: boolean;
  upcoming: number;
};
export type Schedule = { weekday: number; hours: number[] };
export type Block = { id: number; starts_at: string; reason: string };
export type AgendaCell = {
  hour: number;
  state: "open" | "booked" | "blocked";
  past: boolean;
  booking?: AdminBooking;
  block?: { id: number; reason: string };
};
export type Agenda = {
  day: string;
  courts: { id: number; name: string; active: boolean; cells: AgendaCell[] }[];
};
export type Occupancy = {
  scheduled: number;
  blocked: number;
  bookable: number;
  occupied: number;
  percentage: number | null;
};
export type Report = {
  bookings: number;
  cancelled: number;
  amount: number;
  courts: { id: number; name: string; bookings: number; amount: number }[];
  hours: { hour: number; bookings: number }[];
};
export type User = Account & {
  active: boolean;
  created_at: string | null;
  bookings: number;
  upcoming: number;
};

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request(
  path: string,
  method: string,
  data?: object,
): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      credentials: "same-origin",
      ...(data
        ? {
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data),
          }
        : {}),
    });
  } catch {
    throw new ApiError(
      "No pudimos conectar con ReservaYa. Revisa tu conexión y reintenta.",
      0,
    );
  }
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new ApiError(
      typeof error.message === "string"
        ? error.message
        : typeof error.detail === "string"
          ? error.detail
          : "ReservaYa no respondió como esperábamos. Reintenta en un momento.",
      response.status,
    );
  }
  return response;
}

export async function api<T>(
  path: string,
  method = "GET",
  data?: object,
): Promise<T> {
  const response = await request(path, method, data);
  return response.status === 204 ? (undefined as T) : response.json();
}

/** Lista paginada: el total viene en la cabecera X-Total-Count. */
export async function apiPage<T>(path: string) {
  const response = await request(path, "GET");
  const items = (await response.json()) as T[];
  return {
    items,
    total: Number(response.headers.get("X-Total-Count") ?? items.length),
  };
}
