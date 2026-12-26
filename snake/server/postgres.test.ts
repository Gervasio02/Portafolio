import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { execSync } from "node:child_process";
import request from "supertest";
import type { Express } from "express";
import type { PrismaClient } from "@prisma/client";
import type { Mode } from "../src/engine";
import { playBot } from "./bot";

// Recorrido completo contra PostgreSQL. Usa una base exclusiva para pruebas:
// se vacía al comenzar.
vi.setConfig({ testTimeout: 30_000 });
const url = process.env.SNAKE_PRUEBAS_POSTGRES;

describe.skipIf(!url)("API con PostgreSQL", () => {
  let app: Express;
  let prisma: PrismaClient;
  const password = "clave-de-prueba";

  beforeAll(async () => {
    if (!/prueba|test/i.test(new URL(url!).pathname))
      throw new Error(
        "SNAKE_PRUEBAS_POSTGRES debe apuntar a una base cuyo nombre incluya «prueba» o «test»: se borra su contenido.",
      );
    process.env.DATABASE_URL = url;
    process.env.ACCESS_SECRET = "test-secret-which-is-at-least-32-characters";
    process.env.ADMIN_USUARIO = "Guardaparque";
    process.env.ADMIN_CLAVE = "clave-larga-de-prueba";
    execSync("npx prisma migrate deploy", { stdio: "pipe" });
    app = (await import("./app")).default;
    prisma = (await import("./db")).prisma;
    await prisma.moderationLog.deleteMany();
    await prisma.user.deleteMany();
    await (await import("./admin")).ensureAdmin();
  }, 120_000);
  afterEach(() => vi.restoreAllMocks());
  afterAll(() => prisma?.$disconnect());

  const register = async (name: string) => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ name, password });
    expect(res.status).toBe(201);
    return {
      id: res.body.user.id as string,
      auth: { Authorization: `Bearer ${res.body.accessToken}` },
      cookie: res.headers["set-cookie"][0].split(";")[0],
    };
  };
  const enter = async (name: string, pass: string) => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ name, password: pass });
    return { Authorization: `Bearer ${res.body.accessToken}` };
  };
  /** Pide un pase y juega con su semilla. */
  const play = async (mode: Mode, goal: number, daily = false) => {
    const { body } = await request(app)
      .post("/api/games/ticket")
      .send({ mode, daily });
    const game = playBot(body.mode, body.seed, goal, 0.2);
    return {
      duration: game.duration,
      score: game.score,
      body: {
        ticket: body.ticket,
        ticks: game.ticks,
        score: game.score,
        moves: game.moves,
      },
    };
  };
  const submit = (
    auth: Record<string, string>,
    game: Awaited<ReturnType<typeof play>>,
    waited = game.duration + 2000,
  ) => {
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now + waited);
    return request(app).post("/api/games").set(auth).send(game.body);
  };

  it("guarda una partida una sola vez y solo con tiempo suficiente", async () => {
    const ana = await register("Ana_Pruebas");
    const game = await play("classic", 60);
    const early = await submit(ana.auth, game, 100);
    expect(early.status).toBe(422);
    expect(early.body.error).toContain("antes de lo que se demora");
    vi.restoreAllMocks();
    const first = await submit(ana.auth, game);
    expect(first.status).toBe(201);
    const again = await submit(ana.auth, game);
    expect(again.status).toBe(200);
    expect(again.body.id).toBe(first.body.id);
    vi.restoreAllMocks();
    const thief = await register("Copiona");
    expect((await submit(thief.auth, game)).status).toBe(409);
    const replay = await request(app).get(
      `/api/games/${first.body.id}/replay`,
    );
    expect(replay.body).toMatchObject({ rules: 2, player: "Ana_Pruebas" });
  });

  it("rechaza pases vencidos, ajenos al servidor o de otra semilla", async () => {
    const auth = (await register("Tramposa")).auth;
    const game = await play("classic", 60);
    const other = await play("classic", 60);
    const swapped = { ...game, body: { ...game.body, ticket: other.body.ticket } };
    expect((await submit(auth, swapped)).status).toBe(422);
    const fake = { ...game, body: { ...game.body, ticket: "a.b.c" } };
    expect((await submit(auth, fake)).status).toBe(422);
    const { signTicket } = await import("./session");
    vi.restoreAllMocks();
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now - 3 * 3_600_000);
    const old = signTicket({ mode: "classic", seed: 5, daily: null });
    vi.restoreAllMocks();
    const expired = await request(app)
      .post("/api/games")
      .set(auth)
      .send({ ...game.body, ticket: old });
    expect(expired.status).toBe(410);
  });

  it("muestra una sola fila por persona y calcula el puesto", async () => {
    const eva = await register("Eva_Ranking");
    const scores: number[] = [];
    for (const goal of [80, 150]) {
      const game = await play("wrap", goal);
      scores.push(game.score);
      expect((await submit(eva.auth, game)).status).toBe(201);
      vi.restoreAllMocks();
    }
    const { body } = await request(app).get("/api/ranking?mode=wrap");
    const mine = body.filter(
      (row: { user: { name: string } }) => row.user.name === "Eva_Ranking",
    );
    expect(mine).toHaveLength(1);
    expect(mine[0].score).toBe(Math.max(...scores));
    const me = await request(app).get("/api/ranking/me?mode=wrap").set(eva.auth);
    expect(me.body).toMatchObject({ position: 1, score: Math.max(...scores) });
    const profile = await request(app).get("/api/profile").set(eva.auth);
    expect(profile.body.modes).toEqual([
      { mode: "wrap", best: Math.max(...scores), played: 2 },
    ]);
  });

  it("separa el ranking del desafío diario", async () => {
    const dia = await register("Dia_Diario");
    expect((await submit(dia.auth, await play("classic", 60, true))).status).toBe(
      201,
    );
    vi.restoreAllMocks();
    const { body } = await request(app).get("/api/ranking?mode=daily");
    expect(body.map((r: { user: { name: string } }) => r.user.name)).toEqual([
      "Dia_Diario",
    ]);
  });

  it("no permite nombres repetidos ni con otras mayúsculas", async () => {
    await register("Repetida");
    const send = (name: string) =>
      request(app).post("/api/auth/register").send({ name, password });
    expect((await send("Repetida")).status).toBe(409);
    expect((await send("rePETida")).status).toBe(409);
    const race = await Promise.all([send("Simultanea"), send("Simultanea")]);
    expect(race.map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await enter("repetida", password)).Authorization).not.toContain(
      "undefined",
    );
  });

  it("renueva la sesión una sola vez por cookie", async () => {
    const { cookie } = await register("Renovada");
    const refresh = () =>
      request(app).post("/api/auth/refresh").set("Cookie", cookie);
    const both = await Promise.all([refresh(), refresh()]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 401]);
    expect((await refresh()).status).toBe(401);
  });

  it("frena los intentos de adivinar una clave sin bloquear a otros", async () => {
    await register("Victima");
    const attempt = (name: string, pass: string) =>
      request(app).post("/api/auth/login").send({ name, password: pass });
    const codes: number[] = [];
    for (let i = 0; i < 9; i++)
      codes.push((await attempt("Victima", "incorrecta")).status);
    expect(codes.slice(0, 8).every((code) => code === 401)).toBe(true);
    expect(codes[8]).toBe(429);
    const blocked = await attempt("Victima", password);
    expect(blocked.body.error).toContain("15 minutos");
    expect((await attempt("Renovada", password)).status).toBe(200);
  });

  it("modera partidas y nombres dejando registro", async () => {
    // El desafío del día también cuenta en el ranking de su modo: los días en
    // que toca Contrarreloj, la partida de otra prueba aparecería aquí.
    await prisma.game.deleteMany();
    const player = await register("Nombre_Feo");
    const game = await play("timed", 0);
    const saved = await submit(player.auth, game);
    expect(saved.status).toBe(201);
    vi.restoreAllMocks();
    const names = async () =>
      (await request(app).get("/api/ranking?mode=timed")).body.map(
        (row: { user: { name: string } }) => row.user.name,
      );
    const boss = await enter("Guardaparque", "clave-larga-de-prueba");
    const act = (path: string, body: object, auth = boss) =>
      request(app).patch(`/api/admin/${path}`).set(auth).send(body);

    const denied = await act(
      `games/${saved.body.id}`,
      { action: "hide", reason: "porque sí" },
      player.auth as typeof boss,
    );
    expect(denied.status).toBe(403);
    expect(
      (await act(`games/${saved.body.id}`, { action: "hide" })).status,
    ).toBe(400);

    const reason = "Prueba de moderación";
    await act(`players/${player.id}`, { action: "hide_name", reason });
    expect((await names())[0]).toMatch(/^Jugador /);
    const demo = {
      Authorization: `Bearer ${(await request(app).post("/api/auth/demo")).body.accessToken}`,
    };
    for (const path of ["games?filter=todas", "players", "log", "summary"]) {
      const res = await request(app).get(`/api/admin/${path}`).set(demo);
      expect(res.status).toBe(200);
      expect(JSON.stringify(res.body)).not.toContain("Nombre_Feo");
      expect(JSON.stringify(res.body)).not.toContain(reason);
    }
    expect(
      (
        await request(app)
          .get("/api/admin/players?search=Nombre_Feo")
          .set(demo)
      ).body.total,
    ).toBe(0);

    await act(`players/${player.id}`, { action: "restore_name" });
    await act(`games/${saved.body.id}`, { action: "hide", reason });
    expect(await names()).toEqual([]);
    const profile = await request(app).get("/api/profile").set(player.auth);
    expect(profile.body.games[0].hidden).toBe(true);
    const replay = (auth: Record<string, string> = {}) =>
      request(app).get(`/api/games/${saved.body.id}/replay`).set(auth);
    expect((await replay()).status).toBe(404);
    expect((await replay(player.auth)).status).toBe(200);
    expect((await replay(boss)).body.player).toBe("Nombre_Feo");
    expect((await replay(demo)).status).toBe(404);
    const reserved = await request(app)
      .get("/api/admin/games?filter=ocultas")
      .set(demo);
    expect(reserved.body.games[0].player).toMatchObject({
      id: null,
      name: "Nombre reservado",
      alias: null,
    });
    await act(`games/${saved.body.id}`, { action: "restore" });
    expect(await names()).toEqual(["Nombre_Feo"]);

    await act(`players/${player.id}`, { action: "block", reason });
    expect(await names()).toEqual([]);
    const late = await submit(player.auth, await play("classic", 40));
    expect(late.status).toBe(403);
    vi.restoreAllMocks();
    const masked = await request(app).get("/api/admin/players").set(demo);
    expect(JSON.stringify(masked.body)).not.toContain("Nombre_Feo");
    const log = await request(app).get("/api/admin/log").set(boss);
    expect(log.body.map((row: { action: string }) => row.action)).toEqual([
      "player.block",
      "game.restore",
      "game.hide",
      "player.restore_name",
      "player.hide_name",
    ]);

    // Borrar la cuenta no libera un nombre sancionado.
    const gone = await request(app)
      .delete("/api/profile")
      .set(player.auth)
      .send({ password });
    expect(gone.status).toBe(204);
    const back = await request(app)
      .post("/api/auth/register")
      .send({ name: "nombre_feo", password });
    expect(back.status).toBe(409);
  });

  it("la demostración no permite saber a quién se revisa", async () => {
    await prisma.game.deleteMany();
    const boss = await enter("Guardaparque", "clave-larga-de-prueba");
    const visit = async () => ({
      Authorization: `Bearer ${(await request(app).post("/api/auth/demo")).body.accessToken}`,
    });
    const demo = await visit();
    const get = async (path: string, auth: Record<string, string> = {}) =>
      (await request(app).get(path).set(auth)).body;
    const ids: string[] = [];
    for (const [name, goal] of [["Bajo_Lupa", 90], ["Sin_Marca", 60]] as const) {
      const saved = await submit((await register(name)).auth, await play("wrap", goal));
      expect(saved.status).toBe(201);
      vi.restoreAllMocks();
      ids.push(saved.body.id);
    }
    const [marked, clean] = ids;
    await prisma.game.update({
      where: { id: marked },
      data: { flags: ["ruta_casi_perfecta"] },
    });
    await prisma.game.update({ where: { id: clean }, data: { flags: [] } });

    // Nada de lo que publica el ranking o la repetición aparece en el panel.
    const ranking = await get("/api/ranking?mode=wrap");
    expect(ranking).toHaveLength(2);
    const { games } = await get("/api/admin/games?filter=todas", demo);
    expect(games).toHaveLength(2);
    const text = JSON.stringify(games);
    for (const row of ranking) {
      const replay = await get(`/api/games/${row.id}/replay`);
      for (const clue of [row.id, row.createdAt, row.user.name, replay.seed])
        expect(text).not.toContain(String(clue));
      // Pedirla con sesión de demostración no delata si está marcada.
      expect(await get(`/api/games/${row.id}/replay`, demo)).toEqual(replay);
    }
    // Por descarte tampoco: la marcada y la otra solo difieren en la marca.
    const bare = (row: object) => ({ ...row, flags: [] });
    expect(bare(games[0])).toEqual(bare(games[1]));
    expect(games[0]).toMatchObject({
      id: null,
      mode: null,
      score: null,
      ticks: null,
      daily: null,
      createdAt: null,
    });
    // La mejor marca por cuenta es la misma que ya muestra el ranking.
    const players = async () =>
      (await get("/api/admin/players", demo)).players as {
        id: null;
        name: string;
        best: number;
        played: number;
      }[];
    const lupa = async () =>
      (await players()).find((row) => row.name === "Bajo_Lupa");
    expect(await lupa()).toMatchObject({
      id: null,
      played: 1,
      best: ranking.find((r: { id: string }) => r.id === marked).score,
    });

    // La administración conserva todo.
    const full = await get("/api/admin/games?filter=por_revisar", boss);
    expect(full.games[0]).toMatchObject({
      id: marked,
      mode: "wrap",
      player: { name: "Bajo_Lupa" },
    });
    expect(full.games[0].score).toBeGreaterThan(0);

    // Retirada: se puede mirar, pero solo con el id de esta sesión.
    const act = (action: string) =>
      request(app)
        .patch(`/api/admin/games/${marked}`)
        .set(boss)
        .send({ action, reason: "Prueba de cruce" });
    expect((await act("hide")).status).toBe(200);
    expect(await lupa()).toMatchObject({ played: 0, best: 0 });
    const hidden = await get("/api/admin/games?filter=ocultas", demo);
    const sealed = hidden.games[0].id as string;
    expect(JSON.stringify(hidden)).not.toContain(marked);
    expect(JSON.stringify(hidden)).not.toContain("Bajo_Lupa");
    const watch = (id: string, auth: Record<string, string> = {}) =>
      request(app).get(`/api/games/${id}/replay`).set(auth);
    const seen = await watch(sealed, demo);
    expect(seen.status).toBe(200);
    expect(seen.body.player).toBe("Nombre reservado");
    expect((await watch(sealed)).status).toBe(404);
    expect((await watch(sealed, await visit())).status).toBe(404);
    expect((await watch(`v.${sealed.slice(3)}`, demo)).status).toBe(404);
    expect((await watch(marked, demo)).status).toBe(404);
    // Al volver al ranking, el id que quedó guardado deja de servir.
    await act("restore");
    expect((await watch(sealed, demo)).status).toBe(404);
  });

  it("no guarda partidas vacías ni con giros de relleno", async () => {
    const { auth } = await register("Rellena");
    const game = await play("classic", 40);
    const empty = { ...game, body: { ...game.body, score: 0 } };
    expect((await submit(auth, empty)).body.error).toContain("sin puntos");
    vi.restoreAllMocks();
    const moves = Array.from({ length: 5000 }, (_, tick) => ({
      tick,
      direction: "up" as const,
    }));
    const padded = { ...game, body: { ...game.body, moves } };
    expect((await submit(auth, padded)).body.error).toContain("giros");
  });

  it("retira el rol al cambiar la cuenta de administración", async () => {
    const boss = await enter("Guardaparque", "clave-larga-de-prueba");
    const see = () => request(app).get("/api/admin/summary").set(boss);
    expect((await see()).status).toBe(200);
    process.env.ADMIN_USUARIO = "";
    await (await import("./admin")).ensureAdmin();
    process.env.ADMIN_USUARIO = "Guardaparque";
    expect((await see()).status).toBe(403);
  });

  it("no asciende a una cuenta existente a administración", async () => {
    await register("Ya_Existe");
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    process.env.ADMIN_USUARIO = "Ya_Existe";
    await (await import("./admin")).ensureAdmin();
    process.env.ADMIN_USUARIO = "Guardaparque";
    expect(quiet).toHaveBeenCalled();
    const user = await prisma.user.findUnique({ where: { name: "Ya_Existe" } });
    expect(user?.role).toBe("player");
  });

  it("borra la cuenta y sus partidas solo con la contraseña", async () => {
    const { id, auth } = await register("Se_Va");
    await submit(auth, await play("classic", 40));
    vi.restoreAllMocks();
    const remove = (pass: string) =>
      request(app).delete("/api/profile").set(auth).send({ password: pass });
    expect((await remove("otra-clave")).status).toBe(403);
    expect((await remove(password)).status).toBe(204);
    expect(await prisma.game.count({ where: { userId: id } })).toBe(0);
    expect((await request(app).get("/api/profile").set(auth)).status).toBe(401);
  });
});
