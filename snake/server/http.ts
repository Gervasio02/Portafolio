import type { Request, RequestHandler, Response } from "express";
import rateLimit, { ipKeyGenerator, type Options } from "express-rate-limit";

/** Error con un mensaje pensado para mostrarse a la persona. */
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export const asyncRoute =
  (fn: (req: Request, res: Response) => Promise<void>): RequestHandler =>
  (req, res, next) => {
    fn(req, res).catch(next);
  };

/** Límite de frecuencia. Cada ruta crea el suyo: nunca comparten contador. */
export const limit = (
  minutes: number,
  max: number,
  error: string,
  options: Partial<Options> = {},
) =>
  rateLimit({
    windowMs: minutes * 60_000,
    limit: max,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error },
    ...options,
  });

export const byIpAndName = (req: Request) =>
  `${ipKeyGenerator(req.ip ?? "")}|${String(req.body?.name ?? "")
    .trim()
    .toLowerCase()
    .slice(0, 24)}`;
