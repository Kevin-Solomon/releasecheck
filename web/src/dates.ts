const formatter = new Intl.DateTimeFormat(undefined, { dateStyle: "long", timeStyle: "short" });

export const formatDate = (iso: string) => formatter.format(new Date(iso));

export function toLocalInput(iso: string): string {
  const date = new Date(iso);
  const pad = (value: number, length = 2) => String(value).padStart(length, "0");
  const day = [pad(date.getFullYear(), 4), pad(date.getMonth() + 1), pad(date.getDate())].join("-");
  return `${day}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export const fromLocalInput = (value: string) => new Date(value).toISOString();
