import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AccountSwitch, AuthForm } from "@/components/customer-forms";
import { returnPath } from "@/lib/form-state";
import { currentUser } from "@/lib/session";

export const metadata: Metadata = {
  title: "Entrar",
  robots: { index: false },
};

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ volver?: string }>;
}) {
  const { volver } = await searchParams;
  if (await currentUser()) redirect(returnPath(volver ?? "cuenta"));
  return (
    <section className="wrap page slim">
      <h1>Inicia sesión</h1>
      <p className="muted">
        Tu carrito, tus direcciones y tus pedidos de prueba te esperan.
      </p>
      <AuthForm mode="login" returnTo={volver} />
      <AccountSwitch mode="login" back={volver} />
    </section>
  );
}
