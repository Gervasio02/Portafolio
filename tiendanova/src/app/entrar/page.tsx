import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AccountSwitch, AuthForm } from "@/components/customer-forms";
import { DemoProfile } from "@/components/demo-profiles";
import { returnPath } from "@/lib/form-state";
import { temporaryDays } from "@/lib/samples";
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
    <div className="counter-page">
      <div className="wrap counter-head">
        <h1>¿De qué lado del mesón estás?</h1>
        <p>
          Los dos usuarios son de demostración. La cuenta que se abre es solo
          tuya y se borra después de {temporaryDays} días.
        </p>
      </div>
      <div className="wrap counter">
        <DemoProfile role="cliente" returnTo={volver} />
        <section className="counter-top" aria-labelledby="own-title">
          <div className="sheet">
            <h2 id="own-title">Entra con tu cuenta</h2>
            <AuthForm mode="login" returnTo={volver} />
            <AccountSwitch mode="login" back={volver} />
          </div>
        </section>
        <DemoProfile role="dueno" returnTo={volver} />
      </div>
    </div>
  );
}
