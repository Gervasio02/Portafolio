import { afterEach, expect, test, vi } from "vitest";
import { createApi } from "./api.js";

afterEach(() => vi.unstubAllGlobals());
const reply = (status, body) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status });
const session = (id) => ({ accessToken: `token-${id}`, user: { id } });

test("renueva una sola vez cuando varias solicitudes encuentran la sesión vencida", async () => {
  let fresh = false;
  const fetch = vi.fn(async (url) => {
    if (url === "/api/auth/refresh") {
      fresh = true;
      return reply(200, session("ana"));
    }
    return fresh ? reply(200, { url }) : reply(401, { error: "expiró" });
  });
  vi.stubGlobal("fetch", fetch);
  const api = createApi();
  await Promise.all([api.request("/boards"), api.request("/dashboard")]);
  expect(
    fetch.mock.calls.filter(([url]) => url === "/api/auth/refresh"),
  ).toHaveLength(1);
});

test("avisa que la sesión terminó cuando no se puede renovar", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => reply(401, { error: "Expiró." })),
  );
  const api = createApi();
  api.onExpired = vi.fn();
  await expect(api.request("/boards")).rejects.toThrow("Expiró.");
  expect(api.onExpired).toHaveBeenCalledWith("Expiró.");
});

test("no mezcla cuentas si otra persona ingresó en otra pestaña", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url) =>
      url === "/api/auth/login"
        ? reply(200, session("ana"))
        : url === "/api/auth/refresh"
          ? reply(200, session("bruno"))
          : reply(401, {}),
    ),
  );
  const api = createApi();
  api.onExpired = vi.fn();
  await api.signIn("login", {});
  await expect(api.request("/boards")).rejects.toThrow(/otra cuenta/);
  expect(api.onExpired).toHaveBeenCalledOnce();
});

test("explica en español la falta de conexión y un servidor caído", async () => {
  const api = createApi();
  api.onExpired = vi.fn();
  vi.stubGlobal(
    "fetch",
    vi.fn().mockRejectedValue(new TypeError("Failed to fetch")),
  );
  await expect(api.request("/boards")).rejects.toThrow(/No hay conexión/);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("<html>502</html>", { status: 502 })),
  );
  await expect(api.request("/boards")).rejects.toThrow(/no está respondiendo/);
  expect(api.onExpired).not.toHaveBeenCalled();
});
