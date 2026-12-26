import { createContext, useContext } from "react";
import type { Role } from "./api";

/** Lo que la guía sabe reconocer cuando la persona lo hace de verdad. */
export type Hecho =
  | "hora"
  | "turno"
  | "reservado"
  | "comprobante"
  | "mis-reservas"
  | "cancelado"
  | "ver-reserva"
  | "cerrado"
  | "canchas"
  | "precio"
  | "reabierto";

export type Paso = {
  hecho: Hecho;
  titulo: string;
  que: string;
  porque: string;
  ruta: string;
  /** Se da por hecho aunque la persona se haya saltado los pasos previos. */
  adelanta?: boolean;
};

export const PASOS: Record<Role, Paso[]> = {
  client: [
    {
      hecho: "hora",
      titulo: "Mira el recinto a otra hora",
      que: "Toca una hora del tablero. Arriba se encienden las canchas libres a esa hora.",
      porque:
        "Casi siempre el grupo ya tiene la hora y lo que falta es la cancha.",
      ruta: "/",
    },
    {
      hecho: "turno",
      titulo: "Elige un turno libre",
      que: "Toca una cancha encendida o cualquier precio del tablero.",
      porque:
        "El precio que ves ya trae el recargo de la hora punta: es lo que pagas en recepción.",
      ruta: "/",
      adelanta: true,
    },
    {
      hecho: "reservado",
      titulo: "Reserva el turno",
      que: "Revisa la hora y el total en el papel y toca «Reservar turno».",
      porque:
        "Si dos personas confirman a la vez, solo una se queda con la cancha. A la otra se le avisa al instante.",
      ruta: "/",
      adelanta: true,
    },
    {
      hecho: "comprobante",
      titulo: "Abre el comprobante",
      que: "Toca «Ver comprobante».",
      porque:
        "Es lo que muestras al llegar. Con el código, recepción te encuentra sin preguntar el nombre.",
      ruta: "/reservas",
    },
    {
      hecho: "mis-reservas",
      titulo: "Revisa hasta cuándo puedes cancelar",
      que: "Entra a «Mis reservas». Primero sale lo próximo que juegas.",
      porque: "Saber el plazo evita dejar una cancha tomada y vacía.",
      ruta: "/reservas",
    },
    {
      hecho: "cancelado",
      titulo: "Cancela el turno",
      que: "Toca «Cancelar turno» y confirma.",
      porque:
        "La hora vuelve al tablero enseguida y otro grupo la puede tomar.",
      ruta: "/reservas",
    },
  ],
  admin: [
    {
      hecho: "ver-reserva",
      titulo: "Mira quién viene",
      que: "Toca un nombre del tablero para ver su contacto y lo que debe.",
      porque:
        "Cuando alguien llega al mesón, esto responde quién es y a qué cancha va.",
      ruta: "/admin",
    },
    {
      hecho: "cerrado",
      titulo: "Cierra una cancha por mantención",
      que: "Toca un turno libre, elige «Cerrar turno» y escribe el motivo.",
      porque:
        "Deja de ofrecerse al instante: nadie reserva una cancha con la red rota.",
      ruta: "/admin",
    },
    {
      hecho: "canchas",
      titulo: "Entra a los precios",
      que: "Abre «Canchas y precios».",
      porque:
        "Cada cancha tiene dos precios: el normal y el de hora punta, desde las 18:00.",
      ruta: "/admin",
    },
    {
      hecho: "precio",
      titulo: "Cambia un precio",
      que: "Toca «Cambiar precio», escribe el valor nuevo y guarda.",
      porque:
        "Rige para los turnos que se tomen desde ahora. Los ya reservados conservan el suyo.",
      ruta: "/admin/canchas",
    },
    {
      hecho: "reabierto",
      titulo: "Vuelve a abrir el turno",
      que: "En «Recepción», toca el turno que cerraste y ábrelo de nuevo.",
      porque: "Una cancha lista que sigue cerrada es una hora que no se vende.",
      ruta: "/admin",
    },
  ],
};

export type Avance = {
  estado: "activa" | "guardada" | "terminada";
  paso: number;
};
type Guia = {
  avisar: (hecho: Hecho) => void;
  /** Atributos para el control que la guía debe señalar. */
  marca: (hecho: Hecho, aplica?: boolean) => { "data-guia"?: Hecho };
  avance: Avance | undefined;
  abrir: () => void;
};
export const GuiaContext = createContext<Guia>({
  avisar: () => {},
  marca: () => ({}),
  avance: undefined,
  abrir: () => {},
});
export const useGuia = () => useContext(GuiaContext);

/** Avanza solo con lo que pide el paso actual, o con una acción que ya lo supera. */
export function siguiente(pasos: Paso[], avance: Avance, hecho: Hecho): Avance {
  if (avance.estado !== "activa") return avance;
  const index = pasos.findIndex((paso) => paso.hecho === hecho);
  const cuenta =
    index === avance.paso || (index > avance.paso && pasos[index].adelanta);
  if (!cuenta) return avance;
  return index + 1 >= pasos.length
    ? { estado: "terminada", paso: pasos.length }
    : { estado: "activa", paso: index + 1 };
}
