import type { DemoRole } from "./demo-profiles";

/**
 * Recorrido guiado de cada rol. Un paso se da por hecho cuando la página
 * muestra su marca (`data-hecho`), que solo aparece si la acción ocurrió.
 * El control que hay que usar lleva `data-guia`.
 */
export type GuideStep = {
  title: string;
  why: string;
  /** Página donde se hace, para llevar a quien está en otra parte. */
  path: string;
  place: string;
  targets: string[];
  done: string | null;
};

export const guides: Record<DemoRole, { task: string; steps: GuideStep[] }> = {
  cliente: {
    task: "Arma tu mesa, cómprala y sigue el pedido",
    steps: [
      {
        title: "Pon una lámpara en la mesa",
        why: "Está todo menos la luz. Verás si cabe antes de comprarla.",
        path: "/#mesa",
        place: "tu mesa",
        targets: ["poner-lampara"],
        done: "luz-en-mesa",
      },
      {
        title: "Pasa la mesa al carrito",
        why: "Así compras justo lo que mediste, sin buscarlo de nuevo.",
        path: "/#mesa",
        place: "tu mesa",
        targets: ["mesa-al-pedido"],
        done: "mesa-en-pedido",
      },
      {
        title: "Escribe el cupón DEMO10",
        why: "Rebaja un 10 % al pagar, y la tienda sabe qué promoción funcionó.",
        path: "/carrito",
        place: "tu hoja de pedido",
        targets: ["cupon"],
        done: "cupon-escrito",
      },
      {
        title: "Paga en simulado",
        why: "No se cobra nada. La tienda recibe el pedido al instante.",
        path: "/carrito",
        place: "tu hoja de pedido",
        targets: ["pagar"],
        done: "pedido-pagado",
      },
      {
        title: "Encuentra tu pedido en Mi cuenta",
        why: "Ahí vuelve un cliente cuando pregunta «¿dónde viene lo mío?».",
        path: "/cuenta",
        place: "Mi cuenta",
        targets: ["mis-pedidos"],
        done: "pedido-seguido",
      },
    ],
  },
  dueno: {
    task: "Deja la trastienda al día",
    steps: [
      {
        title: "Despacha el pedido que espera",
        why: "Lo pagado va primero: el cliente ya está esperando. Ábrelo y márcalo como enviado.",
        path: "/admin",
        place: "la trastienda",
        targets: ["marcar-enviado", "por-despachar"],
        done: "pedido-enviado",
      },
      {
        title: "Confirma que llegó",
        why: "Desde la entrega corre el plazo del cliente para devolver.",
        path: "/admin/pedidos?estado=SHIPPED",
        place: "los pedidos enviados",
        targets: ["marcar-entregado", "pedido-propio"],
        done: "pedido-entregado",
      },
      {
        title: "Responde la devolución",
        why: "Si la apruebas, la unidad vuelve sola al inventario.",
        path: "/admin/devoluciones",
        place: "Devoluciones",
        targets: ["responder-devolucion"],
        done: "devolucion-respondida",
      },
      {
        title: "Repón la lámpara de práctica",
        why: "Quedan pocas. Anota cuántas unidades entran para no vender lo que no hay.",
        path: "/admin/productos?ver=bajo",
        place: "lo que se está acabando",
        targets: ["reponer", "producto-propio"],
        done: "stock-repuesto",
      },
      {
        title: "Mira lo vendido",
        why: "Con el mesón al día, compara este mes con el anterior y decide qué comprar.",
        path: "/admin#ventas",
        place: "las ventas",
        targets: ["ventas"],
        done: null,
      },
    ],
  },
};

type RoleProgress = { step: number; open: boolean };
export type GuideProgress = {
  account: string;
  roles: Partial<Record<DemoRole, RoleProgress>>;
};
const KEY = "tiendanova.guia.v1";
let memory: string | null = null;

export function readGuideSnapshot() {
  if (memory !== null) return memory;
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}
/** El avance de otra cuenta temporal no sirve: esa cuenta tenía otros pedidos. */
export function parseGuide(raw: string, account: string): GuideProgress {
  const empty = { account, roles: {} };
  try {
    const value = JSON.parse(raw) as GuideProgress;
    if (value.account !== account) return empty;
    const roles: GuideProgress["roles"] = {};
    for (const role of Object.keys(guides) as DemoRole[]) {
      const saved = value.roles?.[role];
      if (saved && Number.isInteger(saved.step) && saved.step >= 0)
        roles[role] = {
          step: Math.min(saved.step, guides[role].steps.length),
          open: saved.open === true,
        };
    }
    return { account, roles };
  } catch {
    return empty;
  }
}
export function subscribeGuide(change: () => void) {
  window.addEventListener(KEY, change);
  return () => window.removeEventListener(KEY, change);
}
export function writeGuide(progress: GuideProgress) {
  memory = JSON.stringify(progress);
  try {
    localStorage.setItem(KEY, memory);
  } catch {
    // Sin almacenamiento, el avance dura lo que dure la visita.
  }
  window.dispatchEvent(new Event(KEY));
}
