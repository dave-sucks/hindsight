/**
 * A schedule's cron as the fields of a schedule form (Repeats, On, At), the
 * way a workflow tool draws one: "Weekdays" · "6:30 PM ET", "Weekly" · "Monday"
 * · "6:30 PM ET", "Monthly" · "The 1st" · "6:30 PM ET". Written for the shapes
 * the schedule uses (lib/agent/engine/schedule.ts): one time, and every day,
 * weekdays, days of the week, or days of the month.
 */

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;

const listed = (field: string): number[] =>
  field.split(",").flatMap((part) => {
    if (!part.includes("-")) return [Number(part)];
    const [a, b] = part.split("-").map(Number);
    return Array.from({ length: b - a + 1 }, (_, i) => a + i);
  });

const inWords = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

export interface ScheduleForm {
  repeats: "Every day" | "Weekdays" | "Weekly" | "Monthly";
  /** The days, for Weekly and Monthly: "Monday", "Tuesday and Thursday", "The 1st". */
  on: string | null;
  at: string;
}

export function scheduleForm(cron: string): ScheduleForm {
  const [minute, hour, dom, , dow] = cron.trim().split(/\s+/);
  const h = Number(hour);
  const at = `${h % 12 || 12}:${minute.padStart(2, "0")} ${h < 12 ? "AM" : "PM"} ET`;
  if (dom !== "*") return { repeats: "Monthly", on: `The ${inWords(listed(dom).map(ordinal))}`, at };
  if (dow === "*") return { repeats: "Every day", on: null, at };
  if (dow === "1-5") return { repeats: "Weekdays", on: null, at };
  return { repeats: "Weekly", on: inWords(listed(dow).map((d) => DAYS[d % 7])), at };
}
