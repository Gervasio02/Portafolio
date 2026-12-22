import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { api, type Availability, type Service, type Sport } from "./api";
import {
  dayTitle,
  hourLabel,
  isDay,
  MAX_DAYS,
  plural,
  price,
  shiftDate,
  SPORTS,
  today,
} from "./format";
import { DemoInvite } from "./DemoInvite";
import { DayStrip, ErrorNote, usePageTitle } from "./ui";

const REASON = { booked: "reservado", blocked: "cerrado", elapsed: "ya pasó" };

function Lane({
  service,
  availability,
}: {
  service: Service;
  availability: Availability | undefined;
}) {
  const slots = availability?.slots ?? [];
  const free = slots.filter((slot) => slot.available).length;
  const day = availability?.day;
  return (
    <article className={`lane surface-${service.sport}`}>
      <header className="lane-head">
        <h2>
          <Link to={`/cancha/${service.id}${day ? `?dia=${day}` : ""}`}>
            {service.name}
          </Link>
        </h2>
        <p>{service.court}</p>
        <p>
          <strong>{price(service.price)}</strong> la hora
          {service.peak_percent > 0 && (
            <> (+{service.peak_percent} % desde las 18:00)</>
          )}
        </p>
        {availability && (
          <p className="lane-count">
            {free
              ? plural(free, "turno libre", "turnos libres")
              : slots.length
                ? "Sin turnos libres este día"
                : "No abre este día"}
          </p>
        )}
      </header>
      <ul className="lane-slots" aria-label={`Turnos de ${service.name}`}>
        {slots.map((slot) => (
          <li key={slot.hour}>
            {slot.available ? (
              <Link
                className="cell free"
                to={`/cancha/${service.id}?dia=${day}&hora=${slot.hour}`}
                aria-label={`${hourLabel(slot.hour)}, libre, ${price(availability!.rates[slot.hour])}`}
              >
                {hourLabel(slot.hour)}
              </Link>
            ) : (
              <span className={`cell ${slot.status}`}>
                {hourLabel(slot.hour)}
                <span className="sr-only">
                  , {REASON[slot.status as keyof typeof REASON]}
                </span>
              </span>
            )}
          </li>
        ))}
      </ul>
    </article>
  );
}

export function HomePage() {
  usePageTitle("Turnos libres de fútbol, pádel y tenis");
  const [params, setParams] = useSearchParams();
  const min = today();
  const asked = params.get("dia");
  const chosen =
    isDay(asked) && asked >= min && asked <= shiftDate(min, MAX_DAYS)
      ? asked
      : null;
  const sport = params.get("deporte");
  const services = useQuery({
    queryKey: ["services"],
    queryFn: () => api<Service[]>("/services"),
  });
  const read = (day: string) => ({
    queryKey: ["availability", "all", day],
    queryFn: () => api<Availability[]>(`/availability?day=${day}`),
    refetchInterval: 30000,
  });
  const first = useQuery(read(chosen ?? min));
  // De noche ya no queda nada para hoy: se muestra mañana en vez de un tablero vacío.
  const skipToday =
    !chosen &&
    Boolean(first.data?.length) &&
    !first.data?.some((item) => item.slots.some((slot) => slot.available));
  const day = skipToday ? shiftDate(min, 1) : (chosen ?? min);
  const next = useQuery({ ...read(day), enabled: skipToday });
  const board = skipToday ? next : first;

  const sports = [...new Set(services.data?.map((item) => item.sport))];
  const visible =
    services.data?.filter((item) => !sport || item.sport === sport) ?? [];
  const set = (key: string, value: string | null) =>
    setParams(
      (current) => {
        const copy = new URLSearchParams(current);
        if (value) copy.set(key, value);
        else copy.delete(key);
        return copy;
      },
      { replace: true },
    );

  return (
    <main id="contenido" className="container home">
      <div className="home-head">
        <h1>¿A qué hora jugamos?</h1>
        <p>
          Estos son los turnos de una hora de cada cancha. Toca uno libre para
          reservarlo.
        </p>
      </div>
      <DayStrip day={day} onChange={(value) => set("dia", value)} />
      {skipToday && (
        <p className="hint" role="status">
          Hoy ya no quedan turnos libres. Te mostramos los de mañana.
        </p>
      )}
      {sports.length > 1 && (
        <div className="filters" role="group" aria-label="Deporte">
          {[null, ...sports].map((item) => (
            <button
              key={item ?? "todos"}
              type="button"
              aria-pressed={(sport ?? null) === item}
              onClick={() => set("deporte", item)}
            >
              {item ? SPORTS[item as Sport] : "Todos"}
            </button>
          ))}
        </div>
      )}
      <ErrorNote
        error={services.error ?? board.error}
        retry={() => {
          void services.refetch();
          void board.refetch();
        }}
      />
      {services.isPending && <p role="status">Buscando turnos…</p>}
      <section className="board" aria-label={`Turnos, ${dayTitle(day)}`}>
        {visible.map((service) => (
          <Lane
            key={service.id}
            service={service}
            availability={board.data?.find(
              (item) => item.service_id === service.id,
            )}
          />
        ))}
      </section>
      {services.isSuccess && !visible.length && (
        <div className="empty">
          <h2>
            {services.data.length
              ? "No hay canchas de ese deporte"
              : "El recinto no tiene canchas publicadas"}
          </h2>
          {services.data.length > 0 && (
            <button
              type="button"
              className="button"
              onClick={() => set("deporte", null)}
            >
              Ver todas las canchas
            </button>
          )}
        </div>
      )}
      {visible.length > 0 && (
        <ul className="legend" aria-hidden="true">
          <li>
            <i className="free" /> Libre
          </li>
          <li>
            <i className="booked" /> Reservado o cerrado
          </li>
          <li>
            <i className="elapsed" /> Ya pasó
          </li>
        </ul>
      )}
      <DemoInvite />
    </main>
  );
}
