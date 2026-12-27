import { randomInt } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import {
  adminLock,
  email,
  hashPassword,
  isActive,
  lockUser,
} from "./accounts.js";
import { demoTeam, isVisitor } from "./demo.js";
import { fail } from "./http.js";

const pageSize = 20;
const uuid = z.uuid();
const listQuery = z.object({
  q: z.string().trim().max(100).default(""),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});

// Sin caracteres que se confunden al dictarla (0/O, 1/l/I).
const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
const temporaryPassword = () =>
  Array.from({ length: 16 }, () => alphabet[randomInt(alphabet.length)]).join(
    "",
  );

export function adminRoutes(db) {
  const router = Router();

  router.use("/admin", (req, res, next) => {
    if (req.user.accountRole !== "ADMIN")
      fail(403, "Esta sección es solo para administradores.");
    res.set("Cache-Control", "private, no-store");
    next();
  });

  // Quien entra a la demo administra solo el equipo de su copia, nunca a
  // personas registradas ni las copias de otros visitantes.
  const people = (req) =>
    req.user.isDemo ? demoTeam(req.user) : { expiresAt: null };
  const boardScope = (req) =>
    req.user.isDemo
      ? { memberships: { some: {}, every: { user: people(req) } } }
      : { memberships: { none: { user: { expiresAt: { not: null } } } } };

  const record = (tx, req, action, detail) =>
    tx.adminEvent.create({
      data: {
        actorId: req.userId,
        actorName: req.user.name,
        action,
        detail: detail.slice(0, 400),
      },
    });

  // Quien actúa debe seguir administrando cuando su cambio llega a aplicarse.
  const administer = (req, action) =>
    db.$transaction(async (tx) => {
      await adminLock(tx);
      const actor = await tx.user.findUnique({ where: { id: req.userId } });
      if (!isActive(actor) || actor.accountRole !== "ADMIN")
        fail(403, "Tu cuenta ya no administra TaskFlow.");
      return action(tx);
    });

  const inTeam = (tx, req, id) =>
    tx.user.count({ where: { AND: [{ id }, people(req)] } });

  async function target(tx, req) {
    const user = await lockUser(tx, uuid.parse(req.params.id));
    if (!user || (req.user.isDemo && !(await inTeam(tx, req, user.id))))
      fail(404, "No encontramos esa cuenta.");
    if (user.isDemo && !req.user.isDemo)
      fail(409, "Las cuentas de demostración no se administran.");
    return user;
  }

  router.get("/admin/summary", async (req, res) => {
    const where = people(req);
    const boards = boardScope(req);
    const [users, disabled, admins, boardCount, cards, sandboxes] =
      await Promise.all([
        db.user.count({ where }),
        db.user.count({
          where: { AND: [where, { disabledAt: { not: null } }] },
        }),
        db.user.count({ where: { AND: [where, { accountRole: "ADMIN" }] } }),
        db.board.count({ where: boards }),
        db.card.count({ where: { column: { board: boards } } }),
        req.user.isDemo
          ? null
          : db.user.count({
              where: { ...isVisitor, expiresAt: { gt: new Date() } },
            }),
      ]);
    res.json({ users, disabled, admins, boards: boardCount, cards, sandboxes });
  });

  router.get("/admin/users", async (req, res) => {
    const { q, page } = listQuery.parse(req.query);
    const contains = { contains: q, mode: "insensitive" };
    const where = {
      AND: [
        people(req),
        q ? { OR: [{ name: contains }, { email: contains }] } : {},
      ],
    };
    const [total, rows] = await db.$transaction([
      db.user.count({ where }),
      db.user.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          name: true,
          email: true,
          accountRole: true,
          disabledAt: true,
          lastLoginAt: true,
          createdAt: true,
          isDemo: true,
          mustChangePassword: true,
          memberships: {
            where: { board: boardScope(req) },
            select: { role: true },
          },
        },
      }),
    ]);
    res.json({
      total,
      page,
      pages: Math.max(1, Math.ceil(total / pageSize)),
      items: rows.map(({ memberships, accountRole, disabledAt, ...user }) => ({
        ...user,
        admin: accountRole === "ADMIN",
        disabled: Boolean(disabledAt),
        boards: memberships.length,
        owned: memberships.filter(({ role }) => role === "OWNER").length,
      })),
    });
  });

  router.patch("/admin/users/:id", async (req, res) => {
    const changes = z
      .object({
        admin: z.boolean().optional(),
        disabled: z.boolean().optional(),
      })
      .refine((value) => Object.keys(value).length > 0, "Indica un cambio.")
      .parse(req.body);
    await administer(req, async (tx) => {
      const user = await target(tx, req);
      if (user.id === req.userId)
        fail(409, "No puedes bloquearte ni cambiar tu propio rol.");
      if (changes.admin !== undefined) {
        await tx.user.update({
          where: { id: user.id },
          data: { accountRole: changes.admin ? "ADMIN" : "USER" },
        });
        await record(
          tx,
          req,
          "USER_ROLE",
          `${user.name} (${user.email}) quedó como ${changes.admin ? "administrador" : "usuario"}.`,
        );
      }
      if (changes.disabled !== undefined) {
        await tx.user.update({
          where: { id: user.id },
          data: { disabledAt: changes.disabled ? new Date() : null },
        });
        if (changes.disabled)
          await tx.session.deleteMany({ where: { userId: user.id } });
        await record(
          tx,
          req,
          changes.disabled ? "USER_BLOCKED" : "USER_UNBLOCKED",
          `Se ${changes.disabled ? "bloqueó" : "desbloqueó"} la cuenta de ${user.name} (${user.email}).`,
        );
      }
    });
    res.status(204).end();
  });

  router.post("/admin/users/:id/password", async (req, res) => {
    const password = temporaryPassword();
    const passwordHash = await hashPassword(password);
    await administer(req, async (tx) => {
      const user = await target(tx, req);
      if (user.id === req.userId)
        fail(409, "Cambia tu contraseña desde «Mi cuenta».");
      await tx.user.update({
        where: { id: user.id },
        data: {
          passwordHash,
          mustChangePassword: true,
          passwordChangedAt: new Date(),
        },
      });
      await tx.session.deleteMany({ where: { userId: user.id } });
      await record(
        tx,
        req,
        "USER_PASSWORD",
        `Se generó una contraseña temporal para ${user.name} (${user.email}).`,
      );
    });
    res.json({ password });
  });

  router.delete("/admin/users/:id", async (req, res) => {
    await administer(req, async (tx) => {
      const user = await target(tx, req);
      if (user.id === req.userId)
        fail(409, "Elimina tu cuenta desde «Mi cuenta».");
      const owned = await tx.membership.findFirst({
        where: { userId: user.id, role: "OWNER" },
        select: { board: { select: { title: true } } },
      });
      if (owned)
        fail(
          409,
          `Es dueño de «${owned.board.title}». Traspasa o elimina sus tableros antes de borrar la cuenta.`,
        );
      // En la demo, lo que hizo esa persona sigue atado a la copia: sin esto
      // quedaría sin autor, a la vista de los administradores reales.
      if (req.user.isDemo)
        await tx.adminEvent.updateMany({
          where: { actorId: user.id },
          data: { actorId: req.userId },
        });
      await tx.user.delete({ where: { id: user.id } });
      await record(
        tx,
        req,
        "USER_DELETED",
        `Se eliminó la cuenta de ${user.name} (${user.email}).`,
      );
    });
    res.status(204).end();
  });

  router.get("/admin/boards", async (req, res) => {
    const { q, page } = listQuery.parse(req.query);
    const contains = { contains: q, mode: "insensitive" };
    const where = {
      AND: [
        boardScope(req),
        q
          ? {
              OR: [
                { title: contains },
                {
                  memberships: {
                    some: {
                      role: "OWNER",
                      user: { OR: [{ name: contains }, { email: contains }] },
                    },
                  },
                },
              ],
            }
          : {},
      ],
    };
    const [total, rows] = await db.$transaction([
      db.board.count({ where }),
      db.board.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          title: true,
          createdAt: true,
          _count: { select: { memberships: true } },
          memberships: {
            where: { role: "OWNER" },
            select: { user: { select: { name: true, email: true } } },
          },
          columns: { select: { _count: { select: { cards: true } } } },
          activities: {
            orderBy: { createdAt: "desc" },
            take: 1,
            select: { createdAt: true },
          },
        },
      }),
    ]);
    res.json({
      total,
      page,
      pages: Math.max(1, Math.ceil(total / pageSize)),
      // Solo datos de gestión: el contenido de las tarjetas sigue siendo privado.
      items: rows.map((board) => ({
        id: board.id,
        title: board.title,
        createdAt: board.createdAt,
        owner: board.memberships[0]?.user ?? null,
        members: board._count.memberships,
        cards: board.columns.reduce((sum, { _count }) => sum + _count.cards, 0),
        lastActivityAt: board.activities[0]?.createdAt ?? null,
      })),
    });
  });

  async function managedBoard(tx, req) {
    const id = uuid.parse(req.params.id);
    await tx.$queryRaw`SELECT id FROM "Board" WHERE id = ${id}::uuid FOR UPDATE`;
    const board = await tx.board.findFirst({
      where: { AND: [{ id }, boardScope(req)] },
    });
    if (!board) fail(404, "No encontramos ese tablero.");
    return board;
  }

  router.patch("/admin/boards/:id/owner", async (req, res) => {
    const { ownerEmail } = z.object({ ownerEmail: email }).parse(req.body);
    await administer(req, async (tx) => {
      const found = await tx.user.findUnique({ where: { email: ownerEmail } });
      const user = found && (await lockUser(tx, found.id));
      const allowed =
        user &&
        (req.user.isDemo ? await inTeam(tx, req, user.id) : !user.isDemo);
      if (!allowed) fail(404, "No hay una cuenta registrada con ese correo.");
      if (user.disabledAt) fail(409, "Esa cuenta está bloqueada.");
      const board = await managedBoard(tx, req);
      await tx.membership.updateMany({
        where: { boardId: board.id, role: "OWNER" },
        data: { role: "EDITOR" },
      });
      await tx.membership.upsert({
        where: { boardId_userId: { boardId: board.id, userId: user.id } },
        create: { boardId: board.id, userId: user.id, role: "OWNER" },
        update: { role: "OWNER" },
      });
      await tx.invitation.deleteMany({
        where: { boardId: board.id, email: user.email },
      });
      await record(
        tx,
        req,
        "BOARD_OWNER",
        `«${board.title}» quedó a cargo de ${user.name} (${user.email}).`,
      );
    });
    res.status(204).end();
  });

  router.delete("/admin/boards/:id", async (req, res) => {
    await administer(req, async (tx) => {
      const board = await managedBoard(tx, req);
      await tx.board.delete({ where: { id: board.id } });
      await record(tx, req, "BOARD_DELETED", `Se eliminó «${board.title}».`);
    });
    res.status(204).end();
  });

  router.get("/admin/events", async (req, res) => {
    const rows = await db.adminEvent.findMany({
      // Cada copia parte con los cambios de ejemplo y suma los propios.
      where: req.user.isDemo
        ? {
            OR: [
              { actor: { isDemo: true, expiresAt: null } },
              { actor: people(req) },
            ],
          }
        : { OR: [{ actorId: null }, { actor: { isDemo: false } }] },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 100,
    });
    res.json(
      rows.map(({ actorId: _actorId, actorName, ...event }) => ({
        ...event,
        actor: actorName,
      })),
    );
  });

  return router;
}
