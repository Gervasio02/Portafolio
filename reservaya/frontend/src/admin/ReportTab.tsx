import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api, type Report } from "../api";
import { courtLabel, hourLabel, price, shiftDate, today } from "../format";
import { ErrorNote } from "../ui";

export function ReportTab() {
  const [start, setStart] = useState(() => shiftDate(today(), -13));
  const [end, setEnd] = useState(today);
  const range = `start=${start}&end=${end}`;
  const report = useQuery({
    queryKey: ["admin", "report", range],
    enabled: Boolean(start && end),
    queryFn: () => api<Report>(`/admin/report?${range}`),
    placeholderData: keepPreviousData,
  });
  const data = report.data;
  const busiest = data?.hours.reduce<Report["hours"][number] | undefined>(
    (best, item) => (!best || item.bookings > best.bookings ? item : best),
    undefined,
  );
  return (
    <section aria-label="Resumen del período">
      <div className="filter-form">
        <label>
          Desde
          <input
            type="date"
            required
            min="2020-01-01"
            max="2099-12-31"
            value={start}
            onChange={(event) =>
              event.target.validity.valid && setStart(event.target.value)
            }
          />
        </label>
        <label>
          Hasta
          <input
            type="date"
            required
            min="2020-01-01"
            max="2099-12-31"
            value={end}
            onChange={(event) =>
              event.target.validity.valid && setEnd(event.target.value)
            }
          />
        </label>
        {!report.error && (
          <a className="button quiet" href={`/api/admin/bookings.csv?${range}`}>
            Descargar para Excel (CSV)
          </a>
        )}
      </div>
      <ErrorNote error={report.error} />
      {report.isPending && <p role="status">Sumando reservas…</p>}
      {data && !report.error && (
        <>
          <p className="lead">
            {data.bookings ? (
              <>
                <strong>{data.bookings}</strong> reservas por{" "}
                <strong>{price(data.amount)}</strong>
                {busiest && (
                  <>
                    . La hora más pedida es la de las{" "}
                    <strong>{hourLabel(busiest.hour)}</strong>
                  </>
                )}
                .
              </>
            ) : (
              "No hay reservas confirmadas en este período."
            )}{" "}
            Canceladas: {data.cancelled}.
          </p>
          {data.bookings > 0 && (
            <div className="split">
              <div>
                <h2>Por cancha</h2>
                <table className="table compact">
                  <thead>
                    <tr>
                      <th>Cancha</th>
                      <th>Reservas</th>
                      <th>Monto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.courts.map((court) => (
                      <tr key={court.id}>
                        <td>{courtLabel(court.name)}</td>
                        <td>{court.bookings}</td>
                        <td>{price(court.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div>
                <h2>Por hora de inicio</h2>
                <table className="table compact">
                  <thead>
                    <tr>
                      <th>Hora</th>
                      <th>Reservas</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.hours.map((item) => (
                      <tr key={item.hour}>
                        <td>{hourLabel(item.hour)}</td>
                        <td>{item.bookings}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          <p className="hint">
            Suma el precio de las reservas confirmadas, incluidas las que aún no
            se juegan. No es dinero cobrado.
          </p>
        </>
      )}
    </section>
  );
}
