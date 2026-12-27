import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AccountSwitch, AuthForm } from "@/components/customer-forms";
import { returnPath } from "@/lib/form-state";
import { currentUser } from "@/lib/session";

export const metadata: Metadata = {
  title: "Crear cuenta",
  robots: { index: false },
};

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ volver?: string }>;
}) {
  const { volver } = await searchParams;
  if (await currentUser()) redirect(returnPath(volver ?? "cuenta"));
  return (
    <section className="wrap page slim sheet">
      <h1>Ficha de cliente</h1>
      <p className="muted">
        Usa datos inventados. La cuenta sirve para comprar y seguir pedidos de
        prueba.
      </p>
      <AuthForm mode="register" returnTo={volver} />
      <AccountSwitch mode="register" back={volver} />
    </section>
  );
}
