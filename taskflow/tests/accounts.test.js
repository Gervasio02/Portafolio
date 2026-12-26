import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { createApp } from "../server/app.js";
import { purgeSandboxes } from "../server/demo.js";

const url = process.env.TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.endsWith("_test"))
  throw new Error(
    "Configura TEST_DATABASE_URL con una base terminada en _test.",
  );
const db = new PrismaClient({ datasourceUrl: url });
const settings = {
  accessSecret: "taskflow-integration-test-access-secret",
  refreshSecret: "taskflow-integration-test-refresh-secret",
  authLimit: 1000,
  demoLimit: 1000,
};
const app = createApp(db, settings);
const run = randomUUID();
const email = (who) => `${who}-${run}@taskflow.test`;
const password = "una-clave-fuerte-1";
let admin, member, outsider;

const call = (method, path, who, body) => {
  const req = request(app)[method](`/api${path}`);
  if (who) req.set("Authorization", `Bearer ${who.accessToken}`);
  return body === undefined ? req : req.send(body);
};
async function register(who, name = "Persona de prueba") {
  const { body } = await call("post", "/auth/register", null, {
    name,
    email: email(who),
    password,
  }).expect(201);
  return body;
}
const login = (who, value = password) =>
  call("post", "/auth/login", null, { email: email(who), password: value });
const enterDemo = async (role) =>
  (await call("post", "/auth/demo", null, { role }).expect(201)).body;
const newBoard = async (who, title = "Tablero") =>
  (await call("post", "/boards", who, { title }).expect(201)).body;
const detail = async (id, who) =>
  (await call("get", `/boards/${id}`, who).expect(200)).body;
async function join(board, owner, guest, role = "EDITOR") {
  const { body } = await call(
    "post",
    `/boards/${board.id}/invitations`,
    owner,
    {
      email: guest.user.email,
      role,
    },
  ).expect(201);
  await call("post", "/invitations/accept", guest, {
    token: body.token,
  }).expect(200);
}

beforeAll(async () => {
  admin = await register("admin", "Administradora");
  member = await register("member");
  outsider = await register("outsider");
  await db.user.update({
    where: { id: admin.user.id },
    data: { accountRole: "ADMIN" },
  });
});
afterAll(async () => {
  await db.adminEvent.deleteMany({ where: { detail: { contains: run } } });
  await db.board.deleteMany({
    where: { memberships: { some: { user: { email: { contains: run } } } } },
  });
  await db.user.deleteMany({ where: { email: { contains: run } } });
  await db.user.updateMany({
    where: { expiresAt: { not: null } },
    data: { expiresAt: new Date(0) },
  });
  await purgeSandboxes(db);
  await db.$disconnect();
});

test("la administración exige el rol en cada ruta y el rol no se puede autoasignar", async () => {
  for (const [method, path, body] of [
    ["get", "/admin/summary"],
    ["get", "/admin/users"],
    ["get", "/admin/boards"],
    ["get", "/admin/events"],
    ["patch", `/admin/users/${outsider.user.id}`, { admin: true }],
    ["post", `/admin/users/${outsider.user.id}/password`, {}],
    ["delete", `/admin/users/${outsider.user.id}`],
    [
      "patch",
      `/admin/boards/${randomUUID()}/owner`,
      { ownerEmail: email("x") },
    ],
    ["delete", `/admin/boards/${randomUUID()}`],
  ]) {
    await call(method, path, null, body).expect(401);
    await call(method, path, member, body).expect(403);
  }
  const { body } = await call("patch", "/account", member, {
    name: "Nombre nuevo",
    accountRole: "ADMIN",
    admin: true,
  }).expect(200);
  expect(body).toMatchObject({ name: "Nombre nuevo", admin: false });
  const other = await call("post", "/auth/register", null, {
    name: "Intrusa",
    email: email("intrusa"),
    password,
    accountRole: "ADMIN",
  }).expect(201);
  expect(other.body.user.admin).toBe(false);
});

test("bloquear una cuenta corta su acceso de inmediato y desbloquear lo devuelve", async () => {
  const person = await register("blocked", "Persona bloqueada");
  const route = `/admin/users/${person.user.id}`;
  await call("get", "/boards", person).expect(200);
  await call("patch", route, admin, { disabled: true }).expect(204);
  await call("get", "/boards", person).expect(401);
  const denied = await login("blocked").expect(403);
  expect(denied.body.error).toMatch(/bloqueada/);
  // Sin la contraseña correcta no se revela que la cuenta está bloqueada.
  await login("blocked", "otra-clave-1").expect(401);
  const list = await call("get", `/admin/users?q=blocked-${run}`, admin).expect(
    200,
  );
  expect(list.body.items).toEqual([
    expect.objectContaining({ id: person.user.id, disabled: true }),
  ]);
  expect(JSON.stringify(list.body)).not.toContain("passwordHash");
  await call("patch", route, admin, { disabled: false }).expect(204);
  await login("blocked").expect(200);
  await call("patch", route, admin, {}).expect(400);
  await call("patch", `/admin/users/${admin.user.id}`, admin, {
    admin: false,
  }).expect(409);
});

test("una contraseña temporal obliga a elegir otra antes de usar la app", async () => {
  const person = await register("forgot");
  const { body } = await call(
    "post",
    `/admin/users/${person.user.id}/password`,
    admin,
  ).expect(200);
  await login("forgot").expect(401);
  const entry = (await login("forgot", body.password).expect(200)).body;
  expect(entry.user.mustChangePassword).toBe(true);
  const blocked = await call("get", "/boards", entry).expect(403);
  expect(blocked.body.code).toBe("PASSWORD_CHANGE");
  await call("post", "/account/password", entry, {
    currentPassword: "incorrecta",
    newPassword: "otra-clave-fuerte-2",
  }).expect(400);
  await call("post", "/account/password", entry, {
    currentPassword: body.password,
    newPassword: body.password,
  }).expect(400);
  const changed = await call("post", "/account/password", entry, {
    currentPassword: body.password,
    newPassword: "otra-clave-fuerte-2",
  }).expect(200);
  expect(changed.body.user.mustChangePassword).toBe(false);
  await call("get", "/boards", changed.body).expect(200);
  const events = await call("get", "/admin/events", admin).expect(200);
  expect(JSON.stringify(events.body)).not.toContain(body.password);
  expect(events.body.map(({ action }) => action)).toContain("USER_PASSWORD");
});

test("cambiar la contraseña cierra las sesiones de otros dispositivos", async () => {
  await register("devices");
  const phone = request.agent(app);
  await phone
    .post("/api/auth/login")
    .send({ email: email("devices"), password })
    .expect(200);
  const laptop = (await login("devices").expect(200)).body;
  await call("post", "/account/password", laptop, {
    currentPassword: password,
    newPassword: "otra-clave-fuerte-2",
  }).expect(200);
  await phone.post("/api/auth/refresh").expect(401);
});

test("administración traspasa y elimina tableros sin mostrar sus tarjetas", async () => {
  const board = await newBoard(member, `Traspaso ${run}`);
  const { columns } = await detail(board.id, member);
  await call("post", `/boards/${board.id}/cards`, member, {
    title: "Contenido reservado",
    columnId: columns[0].id,
  }).expect(201);
  const list = await call(
    "get",
    `/admin/boards?q=${encodeURIComponent(`Traspaso ${run}`)}`,
    admin,
  ).expect(200);
  expect(list.body.items[0]).toMatchObject({
    id: board.id,
    cards: 1,
    members: 1,
    owner: { email: member.user.email },
  });
  expect(JSON.stringify(list.body)).not.toContain("Contenido reservado");
  await call("get", `/boards/${board.id}`, admin).expect(404);

  await call("delete", `/admin/users/${member.user.id}`, admin).expect(409);
  const owner = `/admin/boards/${board.id}/owner`;
  await call("patch", owner, admin, { ownerEmail: email("nadie") }).expect(404);
  await call("patch", owner, admin, { ownerEmail: "no-es-correo" }).expect(400);
  await call("patch", owner, admin, {
    ownerEmail: outsider.user.email,
  }).expect(204);
  expect((await detail(board.id, outsider)).role).toBe("OWNER");
  expect((await detail(board.id, member)).role).toBe("EDITOR");
  await call("delete", `/admin/boards/${board.id}`, admin).expect(204);
  await call("get", `/boards/${board.id}`, outsider).expect(404);
  await call("delete", `/admin/boards/${board.id}`, admin).expect(404);
});

test("nombrar a otra persona administradora y eliminar una cuenta quedan en el registro", async () => {
  const person = await register("second", "Segunda");
  const route = `/admin/users/${person.user.id}`;
  await call("patch", route, admin, { admin: true }).expect(204);
  // El rol nuevo rige con el token que la persona ya tenía.
  await call("get", "/admin/summary", person).expect(200);
  await call("patch", route, admin, { admin: false }).expect(204);
  await call("get", "/admin/summary", person).expect(403);
  await call("delete", route, admin).expect(204);
  await call("get", "/boards", person).expect(401);
  await call("delete", route, admin).expect(404);
  await call("delete", `/admin/users/${admin.user.id}`, admin).expect(409);
  const events = (await call("get", "/admin/events", admin).expect(200)).body;
  expect(events[0]).toMatchObject({
    action: "USER_DELETED",
    actor: "Administradora",
  });
});

test("cada invitado recibe una copia propia que puede editar sin afectar a otros", async () => {
  const [one, two] = [await enterDemo(), await enterDemo()];
  expect(one.user).toMatchObject({ demo: true, admin: false, readOnly: false });
  const mine = (await call("get", "/boards", one).expect(200)).body;
  const theirs = (await call("get", "/boards", two).expect(200)).body;
  expect(mine.map(({ role }) => role).sort()).toEqual(["EDITOR", "OWNER"]);
  expect(theirs.map(({ id }) => id)).not.toContain(mine[0].id);
  await call("get", `/boards/${mine[0].id}`, two).expect(404);
  const own = mine.find(({ role }) => role === "OWNER");
  await call("delete", `/boards/${own.id}`, one).expect(204);
  expect((await call("get", "/boards", two)).body).toHaveLength(2);

  const target = theirs.find(({ role }) => role === "OWNER");
  await call("post", `/boards/${target.id}/invitations`, two, {
    email: member.user.email,
    role: "EDITOR",
  }).expect(403);
  await call("post", "/invitations/accept", two, {
    token: "a".repeat(43),
  }).expect(403);
  await call("post", "/account/password", two, {}).expect(403);
  await call("delete", "/account", two, { password }).expect(403);
  for (let index = 0; index < 4; index++) await newBoard(two, `Extra ${index}`);
  const limit = await call("post", "/boards", two, { title: "Sexto" }).expect(
    409,
  );
  expect(limit.body.error).toMatch(/5 tableros/);

  const [notice] = (await call("get", "/operations", one).expect(200)).body
    .notifications;
  expect(notice.title).toBe("Revisar alertas sin responsable");
});

test("la administración de demo solo alcanza a su propia copia", async () => {
  const visitor = await enterDemo("ADMIN");
  const neighbour = await enterDemo("ADMIN");
  const board = await newBoard(member, `Privado ${run}`);
  const users = (await call("get", "/admin/users", visitor).expect(200)).body;
  expect(users.items.map(({ name }) => name).sort()).toEqual([
    "Administración (demo)",
    "Ana Fuentes",
    "Bruno Salas",
    "Carla Muñoz",
  ]);
  const boards = (await call("get", "/admin/boards", visitor).expect(200)).body;
  expect(boards.total).toBe(2);
  const theirs = (await call("get", "/admin/users", neighbour)).body.items;
  const theirBoards = (await call("get", "/admin/boards", neighbour)).body
    .items;
  const events = (await call("get", "/admin/events", visitor).expect(200)).body;
  const seen = JSON.stringify([users, boards, events]);
  expect(seen).not.toContain(run);
  for (const { id } of theirs) expect(seen).not.toContain(id);
  const search = await call("get", `/admin/users?q=${run}`, visitor).expect(
    200,
  );
  expect(search.body.total).toBe(0);

  // Ni cuentas reales, ni otra copia, ni las personas ficticias compartidas.
  const shared = await db.user.findUnique({
    where: { email: "bruno@equipo.taskflow.example" },
  });
  const bruno = theirs.find(({ name }) => name === "Bruno Salas");
  for (const id of [member.user.id, bruno.id, shared.id])
    for (const [method, path, body] of [
      ["patch", `/admin/users/${id}`, { disabled: true }],
      ["patch", `/admin/users/${id}`, { admin: true }],
      ["post", `/admin/users/${id}/password`, {}],
      ["delete", `/admin/users/${id}`],
    ])
      await call(method, path, visitor, body).expect(404);
  for (const id of [board.id, theirBoards[0].id]) {
    await call("patch", `/admin/boards/${id}/owner`, visitor, {
      ownerEmail: visitor.user.email,
    }).expect(404);
    await call("delete", `/admin/boards/${id}`, visitor).expect(404);
  }
  for (const ownerEmail of [member.user.email, bruno.email])
    await call("patch", `/admin/boards/${boards.items[0].id}/owner`, visitor, {
      ownerEmail,
    }).expect(404);
  await call("get", "/boards", member).expect(200);

  // Quien administra de verdad no ve los espacios temporales en sus listas.
  const real = (
    await call("get", `/admin/users?q=invitado-`, admin).expect(200)
  ).body;
  expect(real.total).toBe(0);
});

test("la administración de demo aplica cambios y quedan solo en su registro", async () => {
  const visitor = await enterDemo("ADMIN");
  const people = (await call("get", "/admin/users", visitor)).body.items;
  const [bruno, carla] = ["Bruno Salas", "Carla Muñoz"].map((name) =>
    people.find((person) => person.name === name),
  );
  await call("patch", `/admin/users/${bruno.id}`, visitor, {
    disabled: true,
  }).expect(204);
  const support = (await call("get", "/admin/boards", visitor)).body.items.find(
    ({ title }) => title === "Operación y soporte",
  );
  await call("patch", `/admin/boards/${support.id}/owner`, visitor, {
    ownerEmail: carla.email,
  }).expect(204);
  const events = (await call("get", "/admin/events", visitor)).body;
  expect(events.slice(0, 2).map(({ action }) => action)).toEqual([
    "BOARD_OWNER",
    "USER_BLOCKED",
  ]);
  const others = [await enterDemo("ADMIN"), admin];
  for (const person of others)
    expect(
      JSON.stringify((await call("get", "/admin/events", person)).body),
    ).not.toContain(bruno.email);

  // La clave temporal sirve para entrar como esa persona, dentro de la copia.
  const { password: temporary } = (
    await call("post", `/admin/users/${carla.id}/password`, visitor).expect(200)
  ).body;
  const signed = (
    await call("post", "/auth/login", null, {
      email: carla.email,
      password: temporary,
    }).expect(200)
  ).body;
  await call("get", "/boards", signed).expect(403);
  const changed = (
    await call("post", "/account/password", signed, {
      currentPassword: temporary,
      newPassword: password,
    }).expect(200)
  ).body;
  expect((await call("get", "/boards", changed).expect(200)).body).toHaveLength(
    2,
  );
  await call("post", "/account/demo-role", changed, { role: "ADMIN" }).expect(
    403,
  );

  await db.user.updateMany({
    where: { email: { endsWith: visitor.user.email.slice("invitado".length) } },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  await purgeSandboxes(db);
  expect(
    await db.adminEvent.count({ where: { detail: { contains: bruno.email } } }),
  ).toBe(0);
});

test("en la demo se cambia de rol sin perder la copia; una cuenta real no puede", async () => {
  const visitor = await enterDemo("USER");
  await call("get", "/admin/summary", visitor).expect(403);
  const board = await newBoard(visitor, "Mi tablero");
  const { body } = await call("post", "/account/demo-role", visitor, {
    role: "ADMIN",
  }).expect(200);
  expect(body).toMatchObject({ id: visitor.user.id, admin: true });
  const boards = (await call("get", "/admin/boards", visitor).expect(200)).body;
  expect(boards.items.map(({ id }) => id)).toContain(board.id);
  await call("post", "/account/demo-role", visitor, { role: "USER" }).expect(
    200,
  );
  await call("get", "/admin/summary", visitor).expect(403);
  await call("post", "/account/demo-role", member, { role: "ADMIN" }).expect(
    403,
  );
  await call("get", "/admin/summary", member).expect(403);
});

test("los espacios vencidos se borran y no arrastran tableros de cuentas reales", async () => {
  const visitor = await enterDemo();
  const [first] = (await call("get", "/boards", visitor)).body;
  const kept = await newBoard(member, `Conservar ${run}`);
  await db.membership.create({
    data: { boardId: kept.id, userId: visitor.user.id, role: "VIEWER" },
  });
  await db.user.update({
    where: { id: visitor.user.id },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  await call("get", "/boards", visitor).expect(401);
  await purgeSandboxes(db);
  expect(await db.user.count({ where: { id: visitor.user.id } })).toBe(0);
  expect(await db.board.count({ where: { id: first.id } })).toBe(0);
  expect(await db.board.count({ where: { id: kept.id } })).toBe(1);
});

test("la cuenta compartida de solo lectura no puede escribir en ninguna ruta", async () => {
  const shared = await register("shared");
  await db.user.update({
    where: { id: shared.user.id },
    data: { readOnly: true },
  });
  await call("get", "/dashboard", shared).expect(200);
  for (const [method, path, body] of [
    ["post", "/boards", { title: "No" }],
    ["post", "/notifications/read", { key: "x" }],
    ["post", "/invitations/accept", { token: "a".repeat(43) }],
    ["patch", "/account", { name: "Cambiado" }],
  ])
    expect((await call(method, path, shared, body).expect(403)).body.code).toBe(
      "READ_ONLY",
    );
});

test("editar un campo conserva los demás y el historial dice qué cambió", async () => {
  const board = await newBoard(member);
  const { columns } = await detail(board.id, member);
  const base = `/boards/${board.id}/cards`;
  const card = (
    await call("post", base, member, {
      title: "Original",
      description: "No perder",
      priority: "HIGH",
      labels: ["Calidad"],
      dueAt: "2030-05-02",
      slaHours: 48,
      assigneeId: member.user.id,
      columnId: columns[0].id,
    }).expect(201)
  ).body;
  const edited = (
    await call("patch", `${base}/${card.id}`, member, {
      title: "Con otro título",
    }).expect(200)
  ).body;
  expect(edited).toEqual({ ...card, title: "Con otro título" });
  const cleared = (
    await call("patch", `${base}/${card.id}`, member, {
      dueAt: null,
      slaHours: null,
      labels: [],
    }).expect(200)
  ).body;
  expect(cleared).toMatchObject({ dueAt: null, slaDueAt: null, labels: [] });
  await call("patch", `${base}/${card.id}`, member, {}).expect(200);
  const second = (
    await call("post", base, member, {
      title: "Segunda",
      columnId: columns[0].id,
    }).expect(201)
  ).body;
  await call("post", `${base}/${second.id}/move`, member, {
    columnId: columns[0].id,
    beforeId: card.id,
  }).expect(204);
  await call("delete", `${base}/${card.id}`, member).expect(204);
  const history = (
    await call("get", `/boards/${board.id}/activity`, member).expect(200)
  ).body.map(({ body }) => body);
  expect(history).toEqual([
    "Eliminó la tarjeta «Con otro título».",
    "Creó la tarjeta en Por hacer.",
    "Cambió fecha límite, etiquetas, SLA.",
    "Cambió título.",
    "Creó la tarjeta en Por hacer.",
  ]);
});

test("los errores de validación nombran el campo en español", async () => {
  const message = async (body, path = "/auth/register") =>
    (await call("post", path, null, body).expect(400)).body.error;
  expect(await message({ name: "A", email: email("z"), password })).toBe(
    "Nombre: usa al menos 2 caracteres.",
  );
  expect(await message({ name: "Ana", email: "ana", password })).toMatch(
    /^Correo: escribe un correo válido/,
  );
  expect(
    await message({ name: "Ana", email: email("z"), password: "corta" }),
  ).toBe("Contraseña: usa al menos 8 caracteres.");
  const taken = await call("post", "/auth/register", null, {
    name: "Ana",
    email: member.user.email,
    password,
  }).expect(409);
  expect(taken.body.error).toMatch(/Ya existe una cuenta/);
});

test("invitaciones pendientes se listan, se anulan y un miembro puede salir solo", async () => {
  const board = await newBoard(member);
  const path = `/boards/${board.id}/invitations`;
  const { body } = await call("post", path, member, {
    email: outsider.user.email,
    role: "VIEWER",
  }).expect(201);
  await call("get", path, outsider).expect(404);
  const pending = (await call("get", path, member).expect(200)).body;
  expect(pending).toHaveLength(1);
  expect(JSON.stringify(pending)).not.toContain(body.token);
  await call("delete", `${path}/${pending[0].id}`, member).expect(204);
  await call("delete", `${path}/${pending[0].id}`, member).expect(404);
  await call("post", "/invitations/accept", outsider, {
    token: body.token,
  }).expect(404);

  await join(board, member, outsider, "VIEWER");
  await call("get", path, outsider).expect(403);
  const people = `/boards/${board.id}/members`;
  await call("delete", `${people}/${member.user.id}`, outsider).expect(403);
  await call("delete", `${people}/${outsider.user.id}`, outsider).expect(204);
  await call("get", `/boards/${board.id}`, outsider).expect(404);
});

test("eliminar la propia cuenta exige contraseña y no deja a otros sin tablero", async () => {
  const person = await register("leaving");
  const board = await newBoard(person, "Compartido");
  await join(board, person, outsider);
  await call("delete", "/account", person, { password: "otra" }).expect(400);
  const denied = await call("delete", "/account", person, { password }).expect(
    409,
  );
  expect(denied.body.error).toContain("Compartido");
  await call(
    "delete",
    `/boards/${board.id}/members/${outsider.user.id}`,
    person,
  ).expect(204);
  await call("delete", "/account", person, { password }).expect(204);
  expect(await db.board.count({ where: { id: board.id } })).toBe(0);
  await login("leaving").expect(401);
});

test("limita las escrituras seguidas de una misma cuenta sin frenar la lectura", async () => {
  const strict = createApp(db, { ...settings, writeLimit: 2 });
  const send = (method, path) => {
    const client = request(strict);
    return client[method](`/api${path}`)
      .set("Authorization", `Bearer ${member.accessToken}`)
      .send(method === "get" ? undefined : { name: "Persona" });
  };
  await send("patch", "/account").expect(200);
  await send("patch", "/account").expect(200);
  await send("patch", "/account").expect(429);
  await send("get", "/boards").expect(200);
});

test("el centro de control adelanta las entregas de los próximos siete días", async () => {
  const person = await register("week");
  const board = await newBoard(person);
  const { columns } = await detail(board.id, person);
  const { asOfDate } = (await call("get", "/dashboard", person)).body;
  const day = (offset) =>
    new Date(Date.parse(asOfDate) + offset * 86400000)
      .toISOString()
      .slice(0, 10);
  for (const [title, offset, column] of [
    ["Ayer", -1, 0],
    ["Hoy", 0, 0],
    ["En seis", 6, 1],
    ["En siete", 7, 0],
    ["Terminada", 1, 2],
  ])
    await call("post", `/boards/${board.id}/cards`, person, {
      title,
      dueAt: day(offset),
      columnId: columns[column].id,
      assigneeId: person.user.id,
    }).expect(201);
  const { upcomingCards } = (await call("get", "/dashboard", person)).body;
  expect(upcomingCards.map(({ title }) => title)).toEqual(["Hoy", "En seis"]);
  expect(upcomingCards[0]).toMatchObject({
    dueAt: asOfDate,
    assignee: "Persona de prueba",
  });
});

test("nadie puede registrarse con los correos de las personas ficticias", async () => {
  for (const address of [
    "ana@equipo.taskflow.example",
    "Equipo@TaskFlow.example",
  ])
    await call("post", "/auth/register", null, {
      name: "Suplantadora",
      email: address,
      password,
    }).expect(400);
});

test("un visitante no puede dejar un tablero de demo sin dueño temporal", async () => {
  const visitor = await enterDemo();
  const support = (await call("get", "/boards", visitor)).body.find(
    ({ role }) => role === "EDITOR",
  );
  await call(
    "delete",
    `/boards/${support.id}/members/${visitor.user.id}`,
    visitor,
  ).expect(403);
  expect((await detail(support.id, visitor)).role).toBe("EDITOR");
});

test("una renovación simultánea no sobrevive al restablecimiento de la contraseña", async () => {
  const person = await register("race");
  for (let round = 0; round < 5; round++) {
    const agent = request.agent(app);
    await db.user.update({
      where: { id: person.user.id },
      data: { mustChangePassword: false },
    });
    const { body } = await call(
      "post",
      `/admin/users/${person.user.id}/password`,
      admin,
    ).expect(200);
    await agent
      .post("/api/auth/login")
      .send({ email: email("race"), password: body.password })
      .expect(200);
    await Promise.all([
      agent.post("/api/auth/refresh"),
      call("post", `/admin/users/${person.user.id}/password`, admin).expect(
        200,
      ),
    ]);
    expect(await db.session.count({ where: { userId: person.user.id } })).toBe(
      0,
    );
  }
});

test("dos administradoras que se bloquean a la vez no dejan la app sin administración", async () => {
  const [one, two] = [await register("adm-a"), await register("adm-b")];
  await db.user.updateMany({
    where: { id: { in: [one.user.id, two.user.id] } },
    data: { accountRole: "ADMIN" },
  });
  const results = await Promise.all([
    call("patch", `/admin/users/${two.user.id}`, one, { disabled: true }),
    call("patch", `/admin/users/${one.user.id}`, two, { disabled: true }),
  ]);
  expect(results.filter(({ status }) => status === 204)).toHaveLength(1);
});

test("el tope de tableros se respeta con solicitudes simultáneas", async () => {
  const visitor = await enterDemo();
  const results = await Promise.all(
    Array.from({ length: 8 }, (_, index) =>
      call("post", "/boards", visitor, { title: `Tablero ${index}` }),
    ),
  );
  expect(results.filter(({ status }) => status === 201)).toHaveLength(4);
});

test("rechaza ingresos enviados desde otro sitio y muchos intentos de contraseña", async () => {
  await call("post", "/auth/demo", null, {})
    .set("Sec-Fetch-Site", "cross-site")
    .expect(403);
  const person = await register("guess");
  for (let attempt = 0; attempt < 5; attempt++)
    await call("delete", "/account", person, { password: "x" }).expect(400);
  await call("delete", "/account", person, { password }).expect(429);
  const strict = createApp(db, { ...settings, demoLimit: 0 });
  await request(strict).post("/api/auth/demo").send({}).expect(429);
});

test("solo la ruta de salud se abre a otros sitios, sin credenciales", async () => {
  const origin = "https://taskflow.example";
  const abierta = createApp(db, { ...settings, origin });
  const caida = createApp(
    { $queryRaw: () => Promise.reject(new Error("clave de la base")) },
    { ...settings, origin },
  );
  const visita = (target, path) =>
    request(target).get(path).set("Origin", "https://otro-sitio.example");

  const sana = await visita(abierta, "/api/health").expect(200, {
    status: "ok",
  });
  const mala = await visita(caida, "/api/health").expect(500);
  for (const { headers } of [sana, mala]) {
    expect(headers["access-control-allow-origin"]).toBe("*");
    expect(headers["access-control-allow-credentials"]).toBeUndefined();
  }
  expect(mala.text).not.toContain("clave de la base");

  for (const path of ["/api/boards", "/api/auth/session", "/api/otra"]) {
    const { headers } = await visita(abierta, path);
    expect(headers["access-control-allow-origin"]).not.toBe("*");
  }
});

test("lo que ocurre en una demo nunca llega al registro real, aunque se borre a su autor", async () => {
  const visitor = await enterDemo("ADMIN");
  const people = (await call("get", "/admin/users", visitor)).body.items;
  const [ana, bruno] = ["Ana Fuentes", "Bruno Salas"].map((name) =>
    people.find((person) => person.name === name),
  );
  const support = (await call("get", "/admin/boards", visitor)).body.items.find(
    ({ title }) => title === "Operación y soporte",
  );
  // Ana entra con una clave temporal, administra y luego la eliminan.
  const { password: temporary } = (
    await call("post", `/admin/users/${ana.id}/password`, visitor).expect(200)
  ).body;
  const first = (
    await call("post", "/auth/login", null, {
      email: ana.email,
      password: temporary,
    }).expect(200)
  ).body;
  const signed = (
    await call("post", "/account/password", first, {
      currentPassword: temporary,
      newPassword: password,
    }).expect(200)
  ).body;
  await call("patch", `/admin/users/${bruno.id}`, signed, {
    disabled: true,
  }).expect(204);
  await call("patch", `/admin/boards/${support.id}/owner`, visitor, {
    ownerEmail: visitor.user.email,
  }).expect(204);
  await call("delete", `/admin/users/${ana.id}`, visitor).expect(204);
  await call("get", "/boards", signed).expect(401);

  const own = (await call("get", "/admin/events", visitor)).body;
  expect(own).toContainEqual(
    expect.objectContaining({ action: "USER_BLOCKED", actor: "Ana Fuentes" }),
  );
  const server = await db.adminEvent.create({
    data: { action: "USER_ROLE", detail: `Desde el servidor ${run}` },
  });
  const real = (await call("get", "/admin/events", admin)).body;
  expect(real.map(({ id }) => id)).toContain(server.id);
  expect(JSON.stringify(real)).not.toContain("taskflow.example");

  // Lo que hizo el visitante se borra con su copia.
  await db.user.updateMany({
    where: { email: { endsWith: visitor.user.email.slice("invitado".length) } },
    data: { expiresAt: new Date(0) },
  });
  await purgeSandboxes(db);
  expect(
    await db.adminEvent.count({ where: { detail: { contains: bruno.email } } }),
  ).toBe(0);
});

test("un visitante no llega a los tableros de otra copia ni genera claves sin límite", async () => {
  const [one, two] = [await enterDemo("ADMIN"), await enterDemo("ADMIN")];
  const [board] = (await call("get", "/boards", two)).body;
  const { columns } = await detail(board.id, two);
  const card = columns.flatMap(({ cards }) => cards)[0];
  const at = `/boards/${board.id}`;
  for (const [method, path, body] of [
    ["get", at],
    ["patch", at, { title: "Ajeno" }],
    ["delete", at],
    ["get", `${at}/activity`],
    ["post", `${at}/cards`, { title: "Ajena", columnId: columns[0].id }],
    ["patch", `${at}/cards/${card.id}`, { title: "Ajena" }],
    ["delete", `${at}/cards/${card.id}`],
    ["post", `${at}/cards/${card.id}/move`, { columnId: columns[2].id }],
    ["post", `${at}/cards/${card.id}/comments`, { body: "Hola" }],
    ["delete", `${at}/members/${two.user.id}`],
  ])
    await call(method, path, one, body).expect(404);

  const [bruno] = (await call("get", "/admin/users?q=Bruno", one)).body.items;
  for (let attempt = 0; attempt < 5; attempt++)
    await call("post", `/admin/users/${bruno.id}/password`, one).expect(200);
  await call("post", `/admin/users/${bruno.id}/password`, one).expect(429);
});
