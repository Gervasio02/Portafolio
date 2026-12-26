import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  api,
  type Court,
  type Service,
  type ServiceData,
  type Sport,
} from "../api";
import { courtLabel, plural, price, SPORTS } from "../format";
import { CourtDrawing } from "../CourtDrawing";
import { useGuia } from "../guia";
import { Dialog, ErrorNote, formData } from "../ui";
import { useCourts, useRefresh } from "./shared";

function CourtForm({
  court,
  courts,
  onDone,
}: {
  court?: Court;
  courts: Court[];
  onDone: () => void;
}) {
  const refresh = useRefresh();
  const save = useMutation({
    mutationFn: (data: object) =>
      api<Court>(
        court ? `/admin/courts/${court.id}` : "/admin/courts",
        court ? "PUT" : "POST",
        data,
      ),
    onSuccess: onDone,
    onSettled: refresh,
  });
  return (
    <form
      className="stack"
      onSubmit={(event) => {
        const form = formData(event);
        const source = Number(form.get("source"));
        save.mutate({
          name: form.get("name"),
          active: form.has("active"),
          ...(source ? { copy_schedule_from: source } : {}),
        });
      }}
    >
      <label>
        Nombre de la cancha
        <input
          name="name"
          required
          minLength={2}
          maxLength={80}
          defaultValue={court?.name}
        />
      </label>
      {!court && (
        <label>
          Horario inicial
          <select name="source">
            {courts.map((item) => (
              <option key={item.id} value={item.id}>
                Igual que {item.name}
              </option>
            ))}
            <option value="">Sin horario, lo defino después</option>
          </select>
        </label>
      )}
      <label className="check">
        <input
          type="checkbox"
          name="active"
          defaultChecked={court?.active ?? true}
        />
        Abierta al público
      </label>
      <ErrorNote error={save.error} />
      <button className="button" disabled={save.isPending}>
        {save.isPending ? "Guardando…" : "Guardar cancha"}
      </button>
    </form>
  );
}

function ServiceForm({
  service,
  court,
  onDone,
}: {
  service?: Service;
  court: Court;
  onDone: () => void;
}) {
  const { avisar } = useGuia();
  const refresh = useRefresh();
  const save = useMutation({
    mutationFn: (data: ServiceData) =>
      api<Service>(
        service ? `/admin/services/${service.id}` : "/admin/services",
        service ? "PUT" : "POST",
        data,
      ),
    onSuccess: (saved) => {
      onDone();
      if (
        service &&
        (saved.price !== service.price ||
          saved.peak_percent !== service.peak_percent)
      )
        avisar("precio");
    },
    onSettled: refresh,
  });
  return (
    <form
      className="stack"
      onSubmit={(event) => {
        const form = formData(event);
        save.mutate({
          court_id: court.id,
          name: String(form.get("name")),
          description: String(form.get("description")),
          sport: form.get("sport") as Sport,
          price: Number(form.get("price")),
          peak_percent: Number(form.get("peak")),
          active: form.has("active"),
        });
      }}
    >
      <label>
        Nombre que ven los jugadores
        <input
          name="name"
          required
          minLength={2}
          maxLength={100}
          defaultValue={service?.name}
        />
      </label>
      <label>
        Descripción
        <textarea
          name="description"
          rows={3}
          maxLength={240}
          defaultValue={service?.description}
        />
      </label>
      <label>
        Deporte
        <select name="sport" defaultValue={service?.sport}>
          {Object.entries(SPORTS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <div className="pair">
        <label>
          Precio por hora (pesos)
          <input
            name="price"
            type="number"
            required
            min={1}
            max={200000}
            step={1}
            defaultValue={service?.price}
          />
        </label>
        <label>
          Recargo 18:00 a 21:00 (%)
          <input
            name="peak"
            type="number"
            required
            min={0}
            max={100}
            step={1}
            defaultValue={service?.peak_percent ?? 20}
          />
        </label>
      </div>
      <label className="check">
        <input
          type="checkbox"
          name="active"
          defaultChecked={service?.active ?? true}
        />
        Visible para reservar
      </label>
      {service && (
        <p className="hint">
          Las reservas ya tomadas conservan el precio con que se confirmaron.
        </p>
      )}
      <ErrorNote error={save.error} />
      <button className="button" disabled={save.isPending}>
        {save.isPending ? "Guardando…" : "Guardar servicio"}
      </button>
    </form>
  );
}

/** El mismo redondeo del servidor: medio peso sube. */
const peakPrice = ({ price, peak_percent }: Service) =>
  Math.floor((price * (100 + peak_percent) + 50) / 100);

type Target =
  | { kind: "court"; court?: Court }
  | { kind: "service"; court: Court; service?: Service };

export function CourtsTab() {
  const { avisar, marca } = useGuia();
  const [target, setTarget] = useState<Target | null>(null);
  const courts = useCourts();
  const services = useQuery({
    queryKey: ["admin", "services"],
    queryFn: () => api<Service[]>("/admin/services"),
  });
  const close = () => setTarget(null);
  const ready = Boolean(services.data);
  useEffect(() => {
    if (ready) avisar("canchas");
  }, [ready, avisar]);
  const sportOf = (id: number) =>
    services.data?.find((item) => item.court_id === id)?.sport;
  return (
    <section aria-label="Canchas y precios">
      <div className="toolbar">
        <p>
          Cada cancha puede ofrecer varios servicios. Comparten los turnos: si
          uno se reserva, los demás también quedan ocupados.
        </p>
        <button
          type="button"
          className="button"
          onClick={() => setTarget({ kind: "court" })}
        >
          Agregar cancha
        </button>
      </div>
      <ErrorNote
        error={courts.error ?? services.error}
        retry={() => {
          void courts.refetch();
          void services.refetch();
        }}
      />
      {(courts.isPending || services.isPending) && (
        <p role="status">Cargando canchas…</p>
      )}
      <div className="court-list">
        {courts.data?.map((court) => (
          <article key={court.id}>
            {sportOf(court.id) && (
              <CourtDrawing sport={sportOf(court.id)!} lit={court.active} />
            )}
            <header>
              <div>
                <h2>{courtLabel(court.name)}</h2>
                <p className="muted">
                  {court.active ? "Abierta" : "Cerrada al público"},{" "}
                  {plural(
                    court.upcoming,
                    "reserva por jugar",
                    "reservas por jugar",
                  )}
                </p>
              </div>
              <button
                type="button"
                className="link"
                aria-label={`Editar cancha ${court.name}`}
                onClick={() => setTarget({ kind: "court", court })}
              >
                Editar cancha
              </button>
            </header>
            <ul>
              {services.data
                ?.filter((item) => item.court_id === court.id)
                .map((service) => (
                  <li key={service.id}>
                    <div>
                      <strong>{service.name}</strong>
                      <p className="muted">
                        {SPORTS[service.sport]}
                        {!service.active && ". Oculto para los jugadores"}
                      </p>
                      <p className="tarifas">
                        <span>
                          <strong>{price(service.price)}</strong> la hora
                        </span>
                        {service.peak_percent > 0 && (
                          <span>
                            <strong>{price(peakPrice(service))}</strong> desde
                            las 18:00
                          </span>
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="link"
                      aria-label={`Cambiar precio de ${service.name}`}
                      {...marca("precio", service === services.data?.[0])}
                      onClick={() =>
                        setTarget({ kind: "service", court, service })
                      }
                    >
                      Cambiar precio
                    </button>
                  </li>
                ))}
            </ul>
            <button
              type="button"
              className="link"
              aria-label={`Agregar servicio en ${court.name}`}
              onClick={() => setTarget({ kind: "service", court })}
            >
              Agregar servicio
            </button>
          </article>
        ))}
      </div>
      {target?.kind === "court" && (
        <Dialog
          title={target.court ? "Editar cancha" : "Agregar cancha"}
          onClose={close}
        >
          <CourtForm
            court={target.court}
            courts={courts.data ?? []}
            onDone={close}
          />
        </Dialog>
      )}
      {target?.kind === "service" && (
        <Dialog
          title={
            target.service
              ? `Editar ${target.service.name}`
              : "Agregar servicio"
          }
          onClose={close}
        >
          <p className="muted">{courtLabel(target.court.name)}</p>
          <ServiceForm
            service={target.service}
            court={target.court}
            onDone={close}
          />
        </Dialog>
      )}
    </section>
  );
}
