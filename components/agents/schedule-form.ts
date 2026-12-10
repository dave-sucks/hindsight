/**
 * A schedule's cron as the fields of a schedule form (Repeats, On, At), the
 * way a workflow tool draws one: "Weekdays" · "6:30 PM", "Weekly" · "Monday"
 * · "6:30 PM", "Monthly" · "The 1st" · "6:30 PM". Written for the shapes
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
  repeats: "Daily" | "Weekdays" | "Weekly" | "Monthly";
  /** The days, for Weekly and Monthly: "Monday", "Tuesday and Thursday", "The 1st". */
  on: string | null;
  /** The time of day, New York time: "6:30 PM". */
  time: string;
}

export function scheduleForm(cron: string): ScheduleForm {
  const [minute, hour, dom, , dow] = cron.trim().split(/\s+/);
  const h = Number(hour);
  const time = `${h % 12 || 12}:${minute.padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
  if (dom !== "*") return { repeats: "Monthly", on: `The ${inWords(listed(dom).map(ordinal))}`, time };
  if (dow === "*") return { repeats: "Daily", on: null, time };
  if (dow === "1-5") return { repeats: "Weekdays", on: null, time };
  return { repeats: "Weekly", on: inWords(listed(dow).map((d) => DAYS[d % 7])), time };
}
