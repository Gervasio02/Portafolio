/**
 * Límite de intentos por ventana, en memoria. Alcanza para una demo con una o
 * dos réplicas; con más tráfico conviene moverlo a la base o a Redis.
 */
const attempts = new Map<string, { count: number; until: number }>();

export function limited(key: string, max: number) {
  const now = Date.now();
  if (attempts.size > 5000)
    for (const [old, entry] of attempts)
      if (entry.until <= now) attempts.delete(old);
  const entry = attempts.get(key);
  return !!entry && entry.until > now && entry.count >= max;
}

export function countAttempt(key: string, windowMs: number) {
  const now = Date.now();
  const entry = attempts.get(key);
  if (entry && entry.until > now) entry.count++;
  else attempts.set(key, { count: 1, until: now + windowMs });
}

/** Cuenta el intento y dice si todavía está permitido. */
export function allow(key: string, max: number, windowMs: number) {
  if (limited(key, max)) return false;
  countAttempt(key, windowMs);
  return true;
}

export const forget = (key: string) => attempts.delete(key);

/**
 * El proxy de Azure agrega la IP real al final de X-Forwarded-For; lo anterior
 * lo escribe el cliente y se puede falsificar.
 */
export function clientIp(headers: Headers) {
  return (
    headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "sin-proxy"
  );
}
