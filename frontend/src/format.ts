// Every time on screen is in the viewer's own zone and says which zone that is.
const clock = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  hour: 'numeric',
  minute: '2-digit',
  timeZoneName: 'short',
});

/** "Wed 2:00 PM CST" in the viewer's time zone. */
export function formatClock(date: Date | string): string {
  return clock.format(new Date(date));
}

/** The viewer's zone as the clock shows it, e.g. "CST". */
export function zoneName(date = new Date()): string {
  return clock.formatToParts(date).find((part) => part.type === 'timeZoneName')?.value ?? '';
}

/** "16 h 42 min" */
export function formatDuration(seconds: number): string {
  const totalMinutes = Math.round(seconds / 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

export function formatMiles(miles: number): string {
  return `${Math.round(miles).toLocaleString()} mi`;
}

export function addHours(iso: string, hours: number): Date {
  return new Date(Date.parse(iso) + hours * 3_600_000);
}

export function nextFullHour(now = new Date()): Date {
  const next = new Date(now);
  next.setHours(now.getHours() + 1, 0, 0, 0);
  return next;
}
