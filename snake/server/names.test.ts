import { describe, expect, it } from "vitest";
import { nameProblem } from "./names";

describe("nombres", () => {
  it.each(["Admin", "4dmin", "gervasio_torres", "DEMO", "Moderador", "m0derad0r"])(
    "reserva %s",
    (name) => expect(nameProblem(name)).toContain("reservado"),
  );
  it.each(["puta", "la_puta", "puta99", "C0nchetumare"])(
    "rechaza %s",
    (name) => expect(nameProblem(name)).toContain("ranking"),
  );
  it.each(["Computador", "Penelope", "diputada_7", "Maqui2026"])(
    "acepta %s",
    (name) => expect(nameProblem(name)).toBeNull(),
  );
});
