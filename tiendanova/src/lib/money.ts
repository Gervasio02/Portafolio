// Aparte de commerce.ts para que el navegador no descargue el cliente de Prisma.
const pesos = new Intl.NumberFormat("es-CL", {
  style: "currency",
  currency: "CLP",
  maximumFractionDigits: 0,
});
export const money = (value: number) => pesos.format(value);
