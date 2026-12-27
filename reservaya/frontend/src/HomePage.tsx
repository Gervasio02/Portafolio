import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { api, type Availability, type Service, type Sport } from "./api";
import { Board, openHours, PEAK_HOUR } from "./Board";
import { CourtDrawing } from "./CourtDrawing";
import {
  courtLabel,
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
import { useGuia } from "./guia";
import { DayStrip, ErrorNote, usePageTitle } from "./ui";

const REASON = { booked: "reservado", blocked: "cerrado", elapsed: "ya pasó" };
const SHORT = { booked: "Tomada", blocked: "Cerrada", elapsed: "" };

const list = (items: string[]) =>
  items.length > 1
    ? `${items.slice(0, -1).join(", ")} o ${items.at(-1)}`
    : (items[0] ?? "");
const inSentence = (day: string) => {
  const title = dayTitle(day);
  return /^(Hoy|Mañana)/.test(title)
    ? title.split(",")[0]
    : `El ${title.toLowerCase()}`;
};

export function HomePage() {
  usePageTitle("Turnos libres de fútbol, pádel y tenis");
  const { avisar, marca } = useGuia();
  const [params, setParams] = useSearchParams();
  const [asked, setAsked] = useState<number | null>(null);
  const min = today();
  const askedDay = params.get("dia");
  const chosenDay =
    isDay(askedDay) && askedDay >= min && askedDay <= shiftDate(min, MAX_DAYS)
      ? askedDay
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
  const first = useQuery(read(chosenDay ?? min));
  // De noche ya no queda nada para hoy: se muestra mañana en vez de un tablero vacío.
  const skipToday =
    !chosenDay &&
    Boolean(first.data?.length) &&
    !first.data?.some((item) => item.slots.some((slot) => slot.available));
  const day = skipToday ? shiftDate(min, 1) : (chosenDay ?? min);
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

  const courts = visible.map((service) => {
    const found = board.data?.find((item) => item.service_id === service.id);
    return {
      service,
      rates: found?.rates ?? {},
      slots: new Map(found?.slots.map((slot) => [slot.hour, slot])),
    };
  });
  const hours = openHours(courts.map(({ slots }) => slots.keys()));
  const past = new Set(
    hours.filter((hour) =>
      courts.every(({ slots }) => {
        const status = slots.get(hour)?.status;
        return !status || status === "elapsed";
      }),
    ),
  );
  // Una hora en que ninguna cancha abre no es una hora pasada.
  for (const hour of [...past])
    if (!courts.some(({ slots }) => slots.has(hour))) past.delete(hour);
  const freeAt = (hour: number) =>
    courts.filter(({ slots }) => slots.get(hour)?.available);
  const earliest = hours.find((hour) => freeAt(hour).length);
  const hour =
    asked !== null && hours.includes(asked) && !past.has(asked)
      ? asked
      : (earliest ?? null);
  const names = (items: typeof courts) =>
    list([
      ...new Set(
        items.map(({ service }) => SPORTS[service.sport].toLowerCase()),
      ),
    ]);
  const later =
    earliest === undefined
      ? []
      : courts
          .filter(({ slots }) => !slots.get(earliest)?.available)
          .flatMap((court) => {
            const at = hours.find((value) => court.slots.get(value)?.available);
            return at === undefined ? [] : [{ ...court, at }];
          });
  const suggested = hours
    .filter((value) => value !== hour && freeAt(value).length > 0)
    .at(-1);
  const firstFree = courts.find(
    ({ slots }) => hour !== null && slots.get(hour)?.available,
  )?.service.id;

  return (
    <main id="contenido" className="container home">
      <div className="respuesta">
        {earliest !== undefined ? (
          <>
            <h1>
              {inSentence(day)} hay cancha desde las {hourLabel(earliest)}
            </h1>
            <p>
              A esa hora puedes jugar {names(freeAt(earliest))}.
              {later.map(
                ({ service, at }) =>
                  ` ${service.name} se libera a las ${hourLabel(at)}.`,
              )}
            </p>
          </>
        ) : (
          <h1>
            {board.data && services.data?.length
              ? `${inSentence(day)} no quedan turnos libres`
              : "¿Qué puedes jugar hoy?"}
          </h1>
        )}
        {skipToday && (
          <p role="status">
            Hoy ya no quedan turnos libres. Te mostramos los de mañana.
          </p>
        )}
      </div>
      <DayStrip day={day} onChange={(value) => set("dia", value)} />
      <ErrorNote
        error={services.error ?? board.error}
        retry={() => {
          void services.refetch();
          void board.refetch();
        }}
      />
      {(services.isPending || (visible.length > 0 && board.isPending)) &&
        !services.error &&
        !board.error && <p role="status">Buscando turnos…</p>}
      {hours.length > 0 && hour !== null && (
        <section className="recinto" aria-label={`Turnos, ${dayTitle(day)}`}>
          <header className="recinto-cabeza">
            <h2 aria-live="polite">
              A las {hourLabel(hour)}{" "}
              {freeAt(hour).length
                ? `hay ${plural(freeAt(hour).length, "cancha libre", "canchas libres")}`
                : "está todo tomado"}
            </h2>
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
          </header>
          <ul className={`plano ${courts.length > 4 ? "muchas" : ""}`}>
            {courts.map(({ service, slots, rates }) => {
              const slot = slots.get(hour);
              const free = Boolean(slot?.available);
              const drawing = (
                <>
                  <CourtDrawing
                    turn
                    sport={service.sport}
                    lit={free}
                    players={slot?.status === "booked"}
                  />
                  <span className="letrero">
                    {free
                      ? "Reservar"
                      : slot
                        ? SHORT[slot.status as keyof typeof SHORT] || "Ya pasó"
                        : "No abre"}
                  </span>
                </>
              );
              return (
                <li key={service.id}>
                  {free ? (
                    <Link
                      className="terreno"
                      to={`/cancha/${service.id}?dia=${day}&hora=${hour}`}
                      aria-label={`Reservar ${service.name} a las ${hourLabel(hour)}, ${price(rates[hour])}`}
                      {...marca("turno", service.id === firstFree)}
                    >
                      {drawing}
                    </Link>
                  ) : (
                    <div className="terreno">{drawing}</div>
                  )}
                  <p className="plano-pie">
                    <span>
                      <strong>{service.name}</strong>{" "}
                      {courtLabel(service.court)}
                    </span>
                    {free && <strong>{price(rates[hour])}</strong>}
                  </p>
                </li>
              );
            })}
          </ul>
          <Board
            label="Todas las horas del día"
            hours={hours}
            past={past}
            pastWidth={0.4}
            peak={
              hours.some((value) => value >= PEAK_HOUR) &&
              visible.some((service) => service.peak_percent > 0)
            }
            chosen={hour}
            onHour={(value) => {
              setAsked(value);
              avisar("hora");
            }}
            hourProps={(value) => marca("hora", value === suggested)}
            lanes={courts.map(({ service, slots, rates }) => ({
              id: service.id,
              sport: service.sport,
              label: `Turnos de ${service.name}`,
              head: (
                <h3>
                  <Link to={`/cancha/${service.id}?dia=${day}`}>
                    {service.name}
                  </Link>
                  <small>{SPORTS[service.sport]}</small>
                </h3>
              ),
              cells: new Map(
                [...slots.values()].map((slot) => [
                  slot.hour,
                  slot.available ? (
                    <Link
                      className="casilla libre"
                      to={`/cancha/${service.id}?dia=${day}&hora=${slot.hour}`}
                      aria-label={`${hourLabel(slot.hour)}, libre, ${price(rates[slot.hour])}`}
                    >
                      {price(rates[slot.hour])}
                    </Link>
                  ) : (
                    <span className={`casilla ${slot.status}`}>
                      <span aria-hidden="true">
                        {SHORT[slot.status as keyof typeof SHORT]}
                      </span>
                      <span className="sr-only">
                        {hourLabel(slot.hour)},{" "}
                        {REASON[slot.status as keyof typeof REASON]}
                      </span>
                    </span>
                  ),
                ]),
              ),
            }))}
          />
          <p className="hint">
            Cada turno dura una hora. Toca una hora para ver qué canchas están
            encendidas, o un precio para reservar ese turno.
          </p>
        </section>
      )}
      {board.data && visible.length > 0 && !hours.length && (
        <div className="empty">
          <p>El recinto no abre este día. Elige otro en la semana.</p>
        </div>
      )}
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
      <DemoInvite />
    </main>
  );
}
