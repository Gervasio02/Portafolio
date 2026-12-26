"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { switchDemo } from "@/app/actions";
import { demoProfiles, type DemoRole } from "@/lib/demo-profiles";
import {
  guides,
  parseGuide,
  readGuideSnapshot,
  subscribeGuide,
  writeGuide,
} from "@/lib/guide";
import { Feedback, useServerForm } from "./fields";

const visible = (element: HTMLElement) => element.offsetParent !== null;

/** Control del paso en esta página: el primero que se vea, en orden. */
function findTarget(targets: string[]) {
  for (const target of targets) {
    const found = [
      ...document.querySelectorAll<HTMLElement>(`[data-guia~="${target}"]`),
    ].find(visible);
    if (found) return found;
  }
  return null;
}

/**
 * Franja de quien usa una cuenta temporal: rol, cambio de rol y guía. La guía
 * es una huincha que se va estirando con cada paso hecho.
 */
export function DemoBar({
  role,
  account,
}: {
  role: DemoRole;
  account: string;
}) {
  const { state, pending, form } = useServerForm(switchDemo);
  const other: DemoRole = role === "dueno" ? "cliente" : "dueno";
  const raw = useSyncExternalStore(
    subscribeGuide,
    readGuideSnapshot,
    () => null,
  );
  const progress = parseGuide(raw ?? "", account);
  const own = progress.roles[role];
  const { task, steps } = guides[role];
  const step = own ? steps[own.step] : undefined;
  const open = !!own?.open;
  const finished = !!own && own.step >= steps.length;
  const path = usePathname();
  const query = useSearchParams();
  const [here, setHere] = useState(false);
  const text = useRef<HTMLDivElement>(null);

  function save(step: number, open: boolean) {
    writeGuide({
      account,
      roles: { ...progress.roles, [role]: { step, open } },
    });
  }

  // Mira la página: señala el control del paso y avanza cuando ve su marca.
  useEffect(() => {
    if (!open || !step) return;
    let marked: HTMLElement | null = null;
    const look = () => {
      if (step.done && document.querySelector(`[data-hecho~="${step.done}"]`)) {
        const now = parseGuide(readGuideSnapshot(), account);
        const current = now.roles[role];
        if (current && steps[current.step] === step)
          writeGuide({
            account,
            roles: {
              ...now.roles,
              [role]: { ...current, step: current.step + 1 },
            },
          });
        return;
      }
      const target = findTarget(step.targets);
      if (target !== marked) {
        marked?.removeAttribute("data-senalado");
        target?.setAttribute("data-senalado", "");
        marked = target;
      }
      setHere(!!target);
    };
    look();
    const observer = new MutationObserver(look);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-hecho", "data-guia", "open", "hidden"],
    });
    return () => {
      observer.disconnect();
      marked?.removeAttribute("data-senalado");
    };
  }, [open, step, steps, role, account, path, query]);

  function show() {
    const target = step && findTarget(step.targets);
    if (!target) return;
    const quiet = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!target.matches("a, button, input, select, textarea"))
      target.tabIndex = -1;
    target.focus({ preventScroll: true });
    target.scrollIntoView({
      block: "center",
      behavior: quiet ? "auto" : "smooth",
    });
  }

  return (
    <aside
      className={open ? "demo-strip open" : "demo-strip"}
      aria-label="Demostración"
    >
      <div className="wrap">
        <div className="demo-role">
          <p>
            Demo como <strong>{demoProfiles[role].short}</strong>.
          </p>
          <form {...form}>
            <input type="hidden" name="perfil" value={other} />
            <button className="link" disabled={pending}>
              {pending
                ? "Cambiando…"
                : `Cambiar a ${demoProfiles[other].short}`}
            </button>
            <Feedback state={state} />
          </form>
          {raw !== null && !open && own && (
            <button
              type="button"
              className="link"
              onClick={() => {
                save(own.step, true);
                requestAnimationFrame(() => text.current?.focus());
              }}
            >
              Guía
              {!finished && own.step > 0 && ` (paso ${own.step + 1})`}
            </button>
          )}
        </div>
        {raw !== null && !own && (
          <div className="guide">
            <p>
              <strong>{task}.</strong> Te guío en {steps.length} pasos.
            </p>
            <div className="row">
              <button
                type="button"
                className="button main"
                onClick={() => {
                  save(0, true);
                  requestAnimationFrame(() => text.current?.focus());
                }}
              >
                Empezar la guía
              </button>
              <button
                type="button"
                className="button quiet"
                onClick={() => save(0, false)}
              >
                Ahora no
              </button>
            </div>
          </div>
        )}
        {raw !== null && open && own && (
          <div className="guide" role="region" aria-label="Guía">
            <div
              ref={text}
              tabIndex={-1}
              aria-live="polite"
              className="guide-text"
            >
              {step ? (
                <>
                  <p>
                    <strong>{step.title}</strong>
                    <span className="sr-only">
                      . Paso {own.step + 1} de {steps.length}.
                    </span>
                  </p>
                  <p>{step.why}</p>
                </>
              ) : (
                <>
                  <p>
                    <strong>
                      {role === "cliente"
                        ? "Tu pedido ya está en la tienda"
                        : "Trastienda al día"}
                    </strong>
                  </p>
                  <p>
                    {role === "cliente"
                      ? "Cambia a dueño y despáchalo tú: te espera en la trastienda."
                      : "Cambia a cliente para ver la tienda desde el otro lado del mesón."}
                  </p>
                </>
              )}
            </div>
            <div className="row">
              {step ? (
                <>
                  {here ? (
                    <button
                      type="button"
                      className="button main"
                      onClick={show}
                    >
                      Mostrar dónde
                    </button>
                  ) : (
                    <Link className="button main" href={step.path}>
                      Ir a {step.place}
                    </Link>
                  )}
                  {here && !step.done && (
                    <button
                      type="button"
                      className="button"
                      onClick={() => save(own.step + 1, true)}
                    >
                      Ya lo hice
                    </button>
                  )}
                  <button
                    type="button"
                    className="button quiet"
                    onClick={() => save(own.step + 1, true)}
                  >
                    Saltar
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="button"
                  onClick={() => save(0, true)}
                >
                  Repetir la guía
                </button>
              )}
              <button
                type="button"
                className="button quiet"
                onClick={() => save(own.step, false)}
              >
                Cerrar
              </button>
            </div>
            <ol
              className="guide-tape"
              aria-hidden
              style={{
                gridTemplateColumns: `repeat(${steps.length}, 1fr)`,
              }}
            >
              {steps.map((item, index) => (
                <li
                  key={item.title}
                  className={
                    index < own.step ? "done" : index === own.step ? "now" : ""
                  }
                >
                  {index + 1}
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </aside>
  );
}
