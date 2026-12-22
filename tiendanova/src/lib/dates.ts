const timeZone = "America/Santiago";
const format = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat("es-CL", { timeZone, ...options });
  return (date: Date) => formatter.format(date);
};
export const longDate = format({ dateStyle: "long" });
export const shortDate = format({ day: "numeric", month: "short" });
export const dateTime = format({ dateStyle: "medium", timeStyle: "short" });

const key = new Intl.DateTimeFormat("en-CA", {
  timeZone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
/** Día calendario en Chile, como AAAA-MM-DD. */
export const dayKey = (date: Date) => key.format(date);
