import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const headers = {
    "Cache-Control": "no-store",
    // Solo aquí: el portafolio lee el código de estado desde otro dominio.
    "Access-Control-Allow-Origin": "*",
  };
  try {
    await db.$queryRaw`SELECT 1`;
    return Response.json({ status: "ok" }, { headers });
  } catch {
    return Response.json({ status: "unavailable" }, { status: 503, headers });
  }
}
