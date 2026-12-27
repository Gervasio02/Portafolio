import { cache } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { db } from "./db";
import type { Panel } from "./access";
import { isExpired } from "./samples";

export const currentUser = cache(async () => {
  const session = await auth();
  if (!session?.user?.id) return null;
  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      temporary: true,
      createdAt: true,
    },
  });
  // La cuenta vencida se borra cuando entra otro visitante; deja de servir ya.
  return user && !isExpired(user) ? user : null;
});

export async function requireUser(returnTo?: string) {
  const user = await currentUser();
  if (!user) redirect(returnTo ? `/entrar?volver=${returnTo}` : "/entrar");
  return user;
}

/**
 * Puerta del panel. La llama cada página y cada acción de /admin: el rol se lee
 * de la base en cada petición, no del token de sesión.
 */
export async function requirePanel(): Promise<Panel> {
  const user = await currentUser();
  if (user?.role !== "ADMIN" && user?.role !== "DEMO") redirect("/panel-demo");
  return { userId: user.id, demo: user.role === "DEMO" };
}
