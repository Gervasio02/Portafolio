import { h } from "./dom.js";

const ES = "es-CL";
const MIN = 60_000;
export const HORA = 3_600_000;
export const DIA = 86_400_000;

const conHora = new Intl.DateTimeFormat(ES, { hour: "2-digit", minute: "2-digit", hour12: false });
const conDia = new Intl.DateTimeFormat(ES, { day: "numeric", month: "short" });
const conAno = new Intl.DateTimeFormat(ES, { day: "numeric", month: "long", year: "numeric" });
const largo = new Intl.DateTimeFormat(ES, { weekday: "long", day: "numeric", month: "long" });

export const numero = (n, decimales = 0) => new Intl.NumberFormat(ES, { maximumFractionDigits: decimales }).format(n);
export const corto = (n) => (n >= 999_500 ? `${numero(n / 1e6, n < 1e7 ? 1 : 0)} M` : n >= 1000 ? `${numero(n / 1000)} mil` : numero(n));
export const hora = (t) => conHora.format(new Date(t));
export const dia = (t) => conDia.format(new Date(t));
export const fecha = (t) => conAno.format(new Date(t));
export const diaLargo = (t) => largo.format(new Date(t));
export const fechaHora = (t) => `${dia(t)}, ${hora(t)}`;
export const plural = (n, uno, varios) => `${numero(n)} ${n === 1 ? uno : varios}`;
export const diasHasta = (t) => Math.floor((new Date(t).getTime() - Date.now()) / DIA);

export function hace(t) {
  const paso = Date.now() - new Date(t).getTime();
  if (paso < MIN) return "recién";
  if (paso < HORA) return `hace ${Math.floor(paso / MIN)} min`;
  if (paso < DIA) return `hace ${Math.floor(paso / HORA)} h`;
  if (paso < 45 * DIA) return `hace ${plural(Math.floor(paso / DIA), "día", "días")}`;
  return `el ${fecha(t)}`;
}

export function duracion(ms) {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < MIN) return `${numero(ms / 1000, 1)} s`;
  if (ms < HORA) return `${numero(ms / MIN)} min`;
  const horas = Math.floor(ms / HORA);
  const minutos = Math.round((ms % HORA) / MIN);
  return minutos ? `${horas} h ${minutos} min` : `${horas} h`;
}

export const leidoHace = (t) => {
  const paso = Math.max(0, Date.now() - Number(t));
  return paso < 5000 ? "recién" : paso < MIN ? `hace ${Math.floor(paso / 1000)} s` : hace(Number(t));
};

export const transcurrido = (desde) => `${Math.max(0, Math.floor((Date.now() - Number(desde)) / 1000))} s`;

export function cuando(t) {
  if (!t) return "sin fecha";
  const nodo = h("time", { datetime: new Date(t).toISOString(), title: fechaHora(t), "data-hace": new Date(t).getTime() }, hace(t));
  return nodo;
}
