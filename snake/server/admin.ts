import { Router } from "express";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "./db";
import { asyncRoute, HttpError, limit } from "./http";
import { checkPassword, hashPassword } from "./password";
import { requireAdmin, requirePanel, type PublicUser } from "./session";

const PAGE = 20;
const page = z.coerce.number().int().min(1).max(10_000).default(1);
const reason = z.string().trim().max(200).optional();
const idParam = z.string().min(1).max(100);

const pending: Prisma.GameWhereInput = {
  flags: { isEmpty: false },
  reviewedAt: null,
  hiddenAt: null,
};
const gameFilter: Record<string, Prisma.GameWhereInput> = {
  por_revisar: pending,
  ocultas: { hiddenAt: { not: null } },
  todas: {},
};

const needReason = (value: string | undefined) => {
  if (!value || value.length < 4)
    throw new HttpError(
      400,
      "Escribe el motivo (al menos 4 letras): queda en la bitácora.",
    );
  return value;
};

export const WITHHELD = "Nombre reservado";
/**
 * La visita de demostración no ve los nombres que moderación ocultó ni los de
 * cuentas o partidas bajo sospecha: nadie debe quedar expuesto en público.
 */
const nameFor = (
  viewer: PublicUser,
  user: { name: string; alias: string | null; blockedAt: Date | null },
  suspicious = false,
) => {
  if (viewer.role !== "demo") return user.name;
  if (suspicious || user.blockedAt) return WITHHELD;
  return user.alias ?? user.name;
};

export const admin = Router();
admin.use(
  limit(1, 120, "Vas muy rápido en el panel. Espera un minuto y sigue."),
);

admin.get(
  "/summary",
  asyncRoute(async (req, res) => {
    await requirePanel(req);
    const [players, games, toReview, hidden, blocked] = await Promise.all([
      prisma.user.count({ where: { role: "player" } }),
      prisma.game.count(),
      prisma.game.count({ where: pending }),
      prisma.game.count({ where: { hiddenAt: { not: null } } }),
      prisma.user.count({ where: { blockedAt: { not: null } } }),
    ]);
    res.json({ players, games, toReview, hidden, blocked });
  }),
);

admin.get(
  "/games",
  asyncRoute(async (req, res) => {
    const viewer = await requirePanel(req);
    const query = z
      .object({
        filter: z
          .enum(["por_revisar", "ocultas", "todas"])
          .default("por_revisar"),
        page,
      })
      .parse(req.query);
    const where = gameFilter[query.filter];
    const [total, rows] = await Promise.all([
      prisma.game.count({ where }),
      prisma.game.findMany({
        where,
        orderBy:
          query.filter === "por_revisar"
            ? [{ score: "desc" }, { id: "asc" }]
            : [{ createdAt: "desc" }, { id: "asc" }],
        skip: (query.page - 1) * PAGE,
        take: PAGE,
        select: {
          id: true,
          mode: true,
          score: true,
          ticks: true,
          flags: true,
          ticketId: true,
          daily: true,
          reviewedAt: true,
          hiddenAt: true,
          hiddenReason: true,
          createdAt: true,
          user: {
            select: { id: true, name: true, alias: true, blockedAt: true },
          },
        },
      }),
    ]);
    res.json({
      total,
      pages: Math.max(1, Math.ceil(total / PAGE)),
      games: rows.map(({ ticketId, user, hiddenReason, ...game }) => {
        const name = nameFor(
          viewer,
          user,
          game.hiddenAt !== null || game.flags.length > 0,
        );
        // Con el id o el alias bastaría para buscar a la persona en la otra lista.
        const withheld = name === WITHHELD;
        return {
          ...game,
          hiddenReason: viewer.role === "demo" ? null : hiddenReason,
          // Las partidas anteriores a los pases no tienen control de tiempo.
          timed: ticketId !== null,
          player: {
            id: withheld ? null : user.id,
            name,
            alias: withheld ? null : user.alias,
            blocked: user.blockedAt !== null,
          },
        };
      }),
    });
  }),
);

admin.patch(
  "/games/:id",
  asyncRoute(async (req, res) => {
    const actor = await requireAdmin(req);
    const id = idParam.parse(req.params.id);
    const body = z
      .object({ action: z.enum(["hide", "restore", "approve"]), reason })
      .strict()
      .parse(req.body);
    const game = await prisma.game.findUnique({
      where: { id },
      include: { user: { select: { name: true } } },
    });
    if (!game) throw new HttpError(404, "Esa partida ya no existe.");
    const now = new Date();
    const data: Prisma.GameUpdateInput =
      body.action === "hide"
        ? {
            hiddenAt: now,
            hiddenReason: needReason(body.reason),
            reviewedAt: now,
          }
        : { hiddenAt: null, hiddenReason: null, reviewedAt: now };
    await prisma.$transaction([
      prisma.game.update({ where: { id }, data }),
      prisma.moderationLog.create({
        data: {
          actorName: actor.name,
          action: `game.${body.action}`,
          targetType: "game",
          targetId: id,
          targetName: `${game.score} puntos de ${game.user.name}`,
          reason: body.reason || null,
        },
      }),
    ]);
    res.json({ ok: true });
  }),
);

admin.get(
  "/players",
  asyncRoute(async (req, res) => {
    const viewer = await requirePanel(req);
    const query = z
      .object({ search: z.string().trim().max(24).default(""), page })
      .parse(req.query);
    const like = { contains: query.search, mode: "insensitive" as const };
    const where: Prisma.UserWhereInput = {
      role: "player",
      ...(query.search
        ? viewer.role === "demo"
          ? // Buscar por el nombre original delataría lo que se ocultó.
            {
              blockedAt: null,
              OR: [{ alias: like }, { alias: null, name: like }],
            }
          : { OR: [{ alias: like }, { name: like }] }
        : {}),
    };
    const [total, rows] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        skip: (query.page - 1) * PAGE,
        take: PAGE,
        select: {
          id: true,
          name: true,
          alias: true,
          blockedAt: true,
          createdAt: true,
          _count: { select: { games: true } },
        },
      }),
    ]);
    const best = await prisma.game.groupBy({
      by: ["userId"],
      where: { userId: { in: rows.map((row) => row.id) } },
      _max: { score: true },
    });
    const bestOf = new Map(best.map((row) => [row.userId, row._max.score]));
    res.json({
      total,
      pages: Math.max(1, Math.ceil(total / PAGE)),
      players: rows.map(({ _count, ...user }) => ({
        ...user,
        name: nameFor(viewer, user),
        played: _count.games,
        best: bestOf.get(user.id) ?? 0,
      })),
    });
  }),
);

admin.patch(
  "/players/:id",
  asyncRoute(async (req, res) => {
    const actor = await requireAdmin(req);
    const id = idParam.parse(req.params.id);
    const body = z
      .object({
        action: z.enum(["hide_name", "restore_name", "block", "unblock"]),
        reason,
      })
      .strict()
      .parse(req.body);
    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) throw new HttpError(404, "Esa cuenta ya no existe.");
    if (user.role === "admin")
      throw new HttpError(403, "No se puede moderar a otra administración.");
    if (body.action === "hide_name" || body.action === "block")
      needReason(body.reason);
    const data: Prisma.UserUpdateInput = {
      // El espacio evita choques: un nombre registrado no puede llevarlo.
      hide_name: { alias: `Jugador ${id.slice(-5).toUpperCase()}` },
      restore_name: { alias: null },
      block: { blockedAt: new Date() },
      unblock: { blockedAt: null },
    }[body.action];
    await prisma.$transaction([
      prisma.user.update({ where: { id }, data }),
      prisma.moderationLog.create({
        data: {
          actorName: actor.name,
          action: `player.${body.action}`,
          targetType: "player",
          targetId: id,
          targetName: user.name,
          reason: body.reason || null,
        },
      }),
    ]);
    res.json({ ok: true });
  }),
);

admin.get(
  "/log",
  asyncRoute(async (req, res) => {
    const viewer = await requirePanel(req);
    const rows = await prisma.moderationLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        actorName: true,
        action: true,
        targetName: true,
        reason: true,
        createdAt: true,
      },
    });
    res.json(
      viewer.role === "demo"
        ? rows.map((row) => ({
            ...row,
            actorName: "Administración",
            targetName: null,
            reason: null,
          }))
        : rows,
    );
  }),
);

/**
 * Crea la cuenta de administración a partir de ADMIN_USUARIO y ADMIN_CLAVE.
 * Sin esas variables no existe ninguna. Nunca asciende a una cuenta que alguien
 * ya registró con ese nombre, y retira el rol a cualquier administración
 * anterior si se cambia o se quita ADMIN_USUARIO.
 */
export async function ensureAdmin() {
  const name = process.env.ADMIN_USUARIO?.trim();
  const password = process.env.ADMIN_CLAVE;
  const former = { role: "admin", name: { not: name || "" } };
  await prisma.$transaction([
    prisma.session.deleteMany({ where: { user: former } }),
    prisma.user.updateMany({ where: former, data: { role: "player" } }),
  ]);
  if (!name || !password) return;
  if (!/^[a-zA-Z0-9_]{3,24}$/.test(name) || password.length < 12) {
    console.error(
      "Administración sin crear: ADMIN_USUARIO admite de 3 a 24 letras, números o _ y ADMIN_CLAVE pide al menos 12 caracteres.",
    );
    return;
  }
  const existing = await prisma.user.findUnique({ where: { name } });
  if (existing && existing.role !== "admin") {
    console.error(
      "Administración sin crear: ADMIN_USUARIO ya pertenece a una cuenta de juego. Elige otro.",
    );
    return;
  }
  if (existing) {
    if (await checkPassword(password, existing.passwordHash)) return;
    // Cambiar la clave en el entorno también cierra las sesiones abiertas.
    await prisma.$transaction([
      prisma.session.deleteMany({ where: { userId: existing.id } }),
      prisma.user.update({
        where: { id: existing.id },
        data: { passwordHash: await hashPassword(password) },
      }),
    ]);
    return;
  }
  await prisma.user.create({
    data: {
      name,
      role: "admin",
      passwordHash: await hashPassword(password),
    },
  });
}
