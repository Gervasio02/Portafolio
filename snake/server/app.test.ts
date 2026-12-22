import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";

// Pruebas que no necesitan base de datos.
let app: Express;
beforeAll(async () => {
  process.env.ACCESS_SECRET = "test-secret-which-is-at-least-32-characters";
  process.env.DATABASE_URL ??= "postgresql://nadie@127.0.0.1:1/nada";
  app = (await import("./app")).default;
});

describe("API sin base de datos", () => {
  it("responde la comprobación de salud a otros orígenes", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.headers["cross-origin-resource-policy"]).toBe("cross-origin");
  });
  it("abre solo la comprobación de salud a cualquier origen", async () => {
    const ask = (path: string) =>
      request(app).get(path).set("Origin", "https://otro.example");
    const health = await ask("/api/health");
    expect(health.headers["access-control-allow-origin"]).toBe("*");
    expect(
      health.headers["access-control-allow-credentials"],
    ).toBeUndefined();
    expect(health.body).toEqual({ ok: true });
    const other = await ask("/api/profile");
    expect(other.headers["access-control-allow-origin"]).not.toBe("*");
    expect(other.headers["access-control-allow-origin"]).not.toBe(
      "https://otro.example",
    );
  });
  it("rechaza guardar partidas sin cuenta", async () => {
    const res = await request(app).post("/api/games").send({});
    expect(res.status).toBe(401);
  });
  it("explica qué está mal en el registro", async () => {
    const send = (name: string, password: string) =>
      request(app).post("/api/auth/register").send({ name, password });
    expect((await send("x", "larga12345")).body).toEqual({
      error: "El nombre necesita al menos 3 caracteres.",
      field: "name",
    });
    expect((await send("josé", "larga12345")).body.error).toContain("tilde");
    expect((await send("Maqui", "corta")).body.field).toBe("password");
    expect((await send("Maqui", "ñ".repeat(40))).body.error).toContain(
      "demasiado larga",
    );
    expect((await send("admin", "larga12345")).status).toBe(400);
  });
  it("no trata como error que un invitado no tenga sesión", async () => {
    const res = await request(app).post("/api/auth/refresh");
    expect(res.status).toBe(204);
  });
  it("responde en JSON a envíos mal escritos y rutas desconocidas", async () => {
    const broken = await request(app)
      .post("/api/auth/login")
      .set("Content-Type", "application/json")
      .send("{mal");
    expect(broken.status).toBe(400);
    expect(broken.body.error).toBeTruthy();
    const missing = await request(app).get("/api/nada");
    expect(missing.status).toBe(404);
    expect(missing.body.error).toBeTruthy();
    const huge = await request(app)
      .post("/api/auth/login")
      .send({ name: "a".repeat(20_000), password: "x" });
    expect(huge.status).toBe(413);
  });
  it("entrega pases y no los acepta como token de acceso", async () => {
    const res = await request(app)
      .post("/api/games/ticket")
      .send({ mode: "wrap" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ mode: "wrap", daily: null });
    expect(res.body.seed).toBeGreaterThan(0);
    const misuse = await request(app)
      .get("/api/profile")
      .set("Authorization", `Bearer ${res.body.ticket}`);
    expect(misuse.status).toBe(401);
  });
  it("da la misma semilla a todos en el desafío diario", async () => {
    const ask = () =>
      request(app)
        .post("/api/games/ticket")
        .send({ mode: "classic", daily: true });
    const [a, b] = [(await ask()).body, (await ask()).body];
    expect(a.seed).toBe(b.seed);
    expect(a.daily).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(a.ticket).not.toBe(b.ticket);
  });
  it("la demostración no puede moderar ni usar rutas de cuenta", async () => {
    const { body } = await request(app).post("/api/auth/demo");
    expect(body.user.role).toBe("demo");
    const auth = { Authorization: `Bearer ${body.accessToken}` };
    const attempts = await Promise.all([
      request(app)
        .patch("/api/admin/games/x")
        .set(auth)
        .send({ action: "hide", reason: "prueba" }),
      request(app)
        .patch("/api/admin/players/x")
        .set(auth)
        .send({ action: "block", reason: "prueba" }),
      request(app).post("/api/games").set(auth).send({}),
      request(app).delete("/api/profile").set(auth).send({ password: "x" }),
    ]);
    expect(attempts.map((res) => res.status)).toEqual([403, 403, 403, 403]);
  });
  it("cierra el panel a quien no tiene sesión", async () => {
    for (const path of ["summary", "games", "players", "log"])
      expect((await request(app).get(`/api/admin/${path}`)).status).toBe(401);
  });
});
