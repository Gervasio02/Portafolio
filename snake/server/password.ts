import bcrypt from "bcryptjs";

// En las pruebas se usa el costo mínimo: solo importa el comportamiento.
const COST = process.env.NODE_ENV === "test" ? 4 : 12;

export const hashPassword = (password: string) => bcrypt.hash(password, COST);

// Se compara contra esta clave cuando la cuenta no existe, para que ambas
// respuestas tarden lo mismo y no revelen qué nombres están registrados.
const nobody = bcrypt.hashSync("cuenta-inexistente", COST);

export const checkPassword = (password: string, hash?: string | null) =>
  bcrypt.compare(password, hash ?? nobody);
