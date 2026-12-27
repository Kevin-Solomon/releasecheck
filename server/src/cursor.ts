import { badInput } from "./errors.ts";

export type Cursor = { date: string; id: string };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export const isUuid = (value: string) => UUID.test(value);

export function encodeCursor(date: Date, id: string): string {
  return Buffer.from(`${date.toISOString()}|${id}`).toString("base64url");
}

export function decodeCursor(cursor: string): Cursor {
  const [date = "", id = ""] = Buffer.from(cursor, "base64url").toString("utf8").split("|");
  if (Number.isNaN(Date.parse(date)) || !isUuid(id)) throw badInput("Invalid cursor");
  return { date, id };
}
