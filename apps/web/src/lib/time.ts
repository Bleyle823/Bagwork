export function formatWhen(iso: string | null, status: string, live?: { period: string; clock: string } | null, now = Date.now()): string {
  if (status === "live" && live) return `Live ${live.period} ${live.clock}`;
  if (!iso) return "Open";
  const t = new Date(iso).getTime();
  const diff = t - now;
  if (diff <= 0) return "Closed";
  if (diff < 2 * 60 * 60 * 1000) {
    const mins = Math.floor(diff / 60000);
    const secs = Math.floor((diff % 60000) / 1000);
    return `${mins}:${String(secs).padStart(2, "0")} left`;
  }
  const zone = "America/New_York";
  const time = new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", minute: "2-digit" }).format(new Date(iso));
  const key = (value: number) =>
    new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));
  const day = key(t);
  if (day === key(now)) return `Today ${time}`;
  if (day === key(now + 86_400_000)) return `Tomorrow ${time}`;
  const date = new Intl.DateTimeFormat("en-US", { timeZone: zone, month: "short", day: "numeric" }).format(new Date(iso));
  return `${date}, ${time}`;
}

export function formatAgo(iso: string, now = Date.now()): string {
  const diff = Math.max(0, now - Date.parse(iso));
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

export function formatCountdown(iso: string, now = Date.now()): string {
  const diff = Math.max(0, new Date(iso).getTime() - now);
  const days = Math.floor(diff / 86_400_000);
  const hours = Math.floor((diff % 86_400_000) / 3_600_000);
  return `${days}d ${hours}h left`;
}
