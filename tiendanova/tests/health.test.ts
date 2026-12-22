import { afterEach, describe, expect, it, vi } from "vitest";

const query = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db", () => ({ db: { $queryRaw: query } }));
import { GET } from "../src/app/health/route";

describe("GET /health", () => {
  afterEach(() => query.mockReset());
  it("responde 200 y se puede leer desde otro dominio, sin credenciales", async () => {
    query.mockResolvedValue([]);
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(response.headers.get("access-control-allow-credentials")).toBeNull();
  });
  it("con la base caída responde 503 legible y sin detalles internos", async () => {
    query.mockRejectedValue(new Error("postgresql://usuario:clave@host/base"));
    const response = await GET();
    expect(response.status).toBe(503);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(await response.text()).toBe('{"status":"unavailable"}');
  });
});
