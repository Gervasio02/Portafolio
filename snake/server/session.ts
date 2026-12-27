import type { Request, Response } from "express";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import jwt from "jsonwebtoken";
import type { User } from "@prisma/client";
import type { Mode } from "../src/engine";
import { prisma } from "./db";
import { HttpError } from "./http";

const secret = process.env.ACCESS_SECRET ?? "";
if (secret.length < 32)
  throw new Error("ACCESS_SECRET debe tener al menos 32 caracteres");

const COOKIE = "snake_refresh";
const WEEK = 7 * 24 * 60 * 60 * 1000;
const MAX_SESSIONS = 10;
const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/api/auth",
};
const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");

export type Role = "player" | "admin" | "demo";
export type PublicUser = { id: string; name: string; role: Role };
const DEMO: PublicUser = { id: "demo", name: "Visita", role: "demo" };

export const toPublic = (user: User): PublicUser => ({
  id: user.id,
  name: user.name,
  role: user.role === "admin" ? "admin" : "player",
});

// Los tokens de acceso y los pases de partida se firman con el mismo secreto:
// `audience` impide usar uno en el lugar del otro.
const sign = (audience: string, expiresIn: number, payload: object) =>
  jwt.sign(payload, secret, { audience, expiresIn, algorithm: "HS256" });
const read = (audience: string, token: string) =>
  jwt.verify(token, secret, {
    audience,
    algorithms: ["HS256"],
  }) as jwt.JwtPayload;

const ACCESS = "snake:acceso";
const TICKET = "snake:partida";

const accessFor = (user: PublicUser, extra: object = {}) =>
  sign(ACCESS, 15 * 60, { sub: user.id, role: user.role, ...extra });

export async function openSession(user: User, res: Response) {
  const token = randomBytes(32).toString("base64url");
  // Se conservan las sesiones vigentes más recientes; el resto se cierra.
  const keep = await prisma.session.findMany({
    where: { userId: user.id, expiresAt: { gt: new Date() } },
    orderBy: { expiresAt: "desc" },
    take: MAX_SESSIONS - 1,
    select: { id: true },
  });
  await prisma.session.deleteMany({
    where: { userId: user.id, id: { notIn: keep.map(({ id }) => id) } },
  });
  await prisma.session.create({
    data: {
      userId: user.id,
      tokenHash: hash(token),
      expiresAt: new Date(Date.now() + WEEK),
    },
  });
  res.cookie(COOKIE, token, { ...cookieOptions, maxAge: WEEK });
  const visible = toPublic(user);
  return { user: visible, accessToken: accessFor(visible) };
}

/** Sesión de demostración: no toca la base ni deja cookie. */
export const openDemo = () => ({
  user: DEMO,
  accessToken: accessFor(DEMO, { sid: randomBytes(16).toString("base64url") }),
});

const cookieToken = (req: Request) =>
  typeof req.cookies?.[COOKIE] === "string" ? req.cookies[COOKIE] : "";

export const hasSessionCookie = (req: Request) => cookieToken(req) !== "";

export async function rotateSession(req: Request, res: Response) {
  const tokenHash = hash(cookieToken(req));
  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: { user: true },
  });
  // Borrar primero: si dos pestañas renuevan a la vez, solo una lo consigue.
  const { count } = await prisma.session.deleteMany({ where: { tokenHash } });
  if (!session || !count || session.expiresAt <= new Date())
    throw new HttpError(401, "Tu sesión venció. Vuelve a entrar.");
  return openSession(session.user, res);
}

export async function closeSession(req: Request, res: Response) {
  await prisma.session.deleteMany({
    where: { tokenHash: hash(cookieToken(req)) },
  });
  clearSessionCookie(res);
}
export const clearSessionCookie = (res: Response) =>
  res.clearCookie(COOKIE, cookieOptions);

function accessPayload(req: Request) {
  const token = req.get("authorization")?.replace(/^Bearer /, "");
  if (!token) return null;
  try {
    return read(ACCESS, token);
  } catch {
    return null;
  }
}

/** Cuenta que hace la solicitud. El rol y el bloqueo se leen de la base. */
export async function requireUser(req: Request): Promise<User> {
  const payload = accessPayload(req);
  if (payload?.role === "demo")
    throw new HttpError(403, "El recorrido de demostración no tiene cuenta.");
  const user = payload?.sub
    ? await prisma.user.findUnique({ where: { id: payload.sub } })
    : null;
  if (!user) throw new HttpError(401, "Entra a tu cuenta para continuar.");
  return user;
}

/** Permite entrar al panel: administración, o demostración solo para mirar. */
export async function requirePanel(req: Request): Promise<PublicUser> {
  if (accessPayload(req)?.role === "demo") return DEMO;
  const user = await requireUser(req);
  if (user.role !== "admin")
    throw new HttpError(403, "Tu cuenta no puede moderar.");
  return toPublic(user);
}

/** Una partida retirada solo la siguen viendo su dueño y la administración. */
export async function canSeeRemoved(
  req: Request,
  ownerId: string,
): Promise<boolean> {
  const payload = accessPayload(req);
  if (!payload?.sub || payload.role === "demo") return false;
  const user = await prisma.user.findUnique({ where: { id: payload.sub } });
  return user !== null && (user.role === "admin" || user.id === ownerId);
}

// La demostración recibe los id de partidas cifrados y atados a su sesión: no
// se pueden comparar con los del ranking ni usar desde otra sesión.
const SEALED = "v.";
const sealKey = createHash("sha256").update(`snake:id-opaco:${secret}`).digest();
const demoSession = (req: Request) => {
  const payload = accessPayload(req);
  return payload?.role === "demo" && typeof payload.sid === "string"
    ? Buffer.from(payload.sid)
    : null;
};

export function sealId(req: Request, id: string): string | null {
  const session = demoSession(req);
  if (!session) return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", sealKey, iv).setAAD(session);
  const body = Buffer.concat([cipher.update(id, "utf8"), cipher.final()]);
  return (
    SEALED +
    Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url")
  );
}

export const isSealed = (id: string) => id.startsWith(SEALED);

/** El id original, o null si el sello no es de esta sesión de demostración. */
export function unsealId(req: Request, sealed: string): string | null {
  const session = demoSession(req);
  const data = Buffer.from(sealed.slice(SEALED.length), "base64url");
  if (!session || data.length < 29) return null;
  try {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      sealKey,
      data.subarray(0, 12),
      { authTagLength: 16 },
    )
      .setAAD(session)
      .setAuthTag(data.subarray(12, 28));
    return Buffer.concat([
      decipher.update(data.subarray(28)),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return null;
  }
}

export async function requireAdmin(req: Request): Promise<PublicUser> {
  const viewer = await requirePanel(req);
  if (viewer.role !== "admin")
    throw new HttpError(
      403,
      "En la demostración puedes mirar todo, pero no modificar.",
    );
  return viewer;
}

export type Ticket = {
  id: string;
  mode: Mode;
  seed: number;
  daily: string | null;
  issuedAt: number;
};

/** Pase de un solo uso: fija la semilla y la hora de inicio de la partida. */
export function signTicket(ticket: Omit<Ticket, "id" | "issuedAt">): string {
  return sign(TICKET, 2 * 60 * 60, {
    jti: randomBytes(16).toString("base64url"),
    ...ticket,
    issuedAt: Date.now(),
  });
}

export function readTicket(token: string): Ticket {
  try {
    const p = read(TICKET, token);
    return {
      id: p.jti!,
      mode: p.mode,
      seed: p.seed,
      daily: p.daily,
      issuedAt: p.issuedAt,
    };
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError)
      throw new HttpError(
        410,
        "Pasaron más de dos horas desde que empezó la partida y ya no se puede guardar.",
      );
    throw new HttpError(422, "El pase de la partida no es válido.");
  }
}
