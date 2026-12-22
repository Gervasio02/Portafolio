"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function AdminNav({
  toShip,
  returns,
}: {
  toShip: number;
  returns: number;
}) {
  const path = usePathname();
  const links = [
    { href: "/admin", label: "Resumen", count: 0 },
    { href: "/admin/pedidos", label: "Pedidos", count: toShip },
    { href: "/admin/productos", label: "Productos", count: 0 },
    { href: "/admin/devoluciones", label: "Devoluciones", count: returns },
    { href: "/admin/clientes", label: "Clientes", count: 0 },
  ];
  return (
    <nav className="tabs admin-tabs" aria-label="Secciones del panel">
      {links.map(({ href, label, count }) => (
        <Link
          key={href}
          href={href}
          aria-current={
            (href === "/admin" ? path === href : path.startsWith(href))
              ? "page"
              : undefined
          }
        >
          {label}
          {count > 0 && (
            <span className="count">
              {count}
              <span className="sr-only"> por atender</span>
            </span>
          )}
        </Link>
      ))}
    </nav>
  );
}
