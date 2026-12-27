import { decodeCursor, encodeCursor, isUuid } from "./cursor.ts";
import type { Db } from "./db.ts";
import { badInput, notFound } from "./errors.ts";
import { STEPS, computeStatus, type Status, type StepColumn, type StepKey } from "./steps.ts";

type ReleaseRow = {
  id: string;
  name: string;
  release_date: Date;
  additional_info: string | null;
  created_at: Date;
  updated_at: Date;
} & Record<StepColumn, boolean>;

export type Release = {
  id: string;
  name: string;
  date: Date;
  status: Status;
  additionalInfo: string | null;
  steps: { key: StepKey; label: string; completed: boolean }[];
  createdAt: Date;
  updatedAt: Date;
};

export type ReleasePage = { nodes: Release[]; endCursor: string | null; hasNextPage: boolean };

export type ReleaseInput = {
  name?: string | null;
  date?: Date | null;
  additionalInfo?: string | null;
  steps?: { key: StepKey; completed: boolean }[] | null;
};

const MAX_PAGE_SIZE = 100;
const MAX_NAME_LENGTH = 200;
const MAX_INFO_LENGTH = 10_000;

const COLUMNS = [
  "id",
  "name",
  "release_date",
  "additional_info",
  ...STEPS.map((step) => step.column),
  "created_at",
  "updated_at",
].join(", ");

const columnByKey = new Map<StepKey, StepColumn>(STEPS.map((step) => [step.key, step.column]));

function toRelease(row: ReleaseRow): Release {
  return {
    id: row.id,
    name: row.name,
    date: row.release_date,
    status: computeStatus(STEPS.map((step) => row[step.column])),
    additionalInfo: row.additional_info,
    steps: STEPS.map(({ key, label, column }) => ({ key, label, completed: row[column] })),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toColumns(input: ReleaseInput): Map<string, unknown> {
  const columns = new Map<string, unknown>();
  if (input.name !== undefined) {
    const name = input.name?.trim() ?? "";
    if (!name) throw badInput("Name is required");
    if ([...name].length > MAX_NAME_LENGTH) throw badInput(`Name must be at most ${MAX_NAME_LENGTH} characters`);
    columns.set("name", name);
  }
  if (input.date !== undefined) {
    if (!input.date) throw badInput("Date is required");
    columns.set("release_date", input.date);
  }
  if (input.additionalInfo !== undefined) {
    const info = input.additionalInfo?.trim() || null;
    if (info && info.length > MAX_INFO_LENGTH) {
      throw badInput(`Additional info must be at most ${MAX_INFO_LENGTH} characters`);
    }
    columns.set("additional_info", info);
  }
  for (const step of input.steps ?? []) {
    columns.set(columnByKey.get(step.key)!, step.completed);
  }
  return columns;
}

export function createReleaseStore(db: Db) {
  return {
    async list(first: number, after?: string | null): Promise<ReleasePage> {
      if (first < 1 || first > MAX_PAGE_SIZE) throw badInput(`first must be between 1 and ${MAX_PAGE_SIZE}`);
      const cursor = after ? decodeCursor(after) : null;
      const { rows } = await db.query<ReleaseRow>(
        `SELECT ${COLUMNS} FROM releases
         WHERE deleted_at IS NULL ${cursor ? "AND (release_date, id) < ($2, $3)" : ""}
         ORDER BY release_date DESC, id DESC
         LIMIT $1`,
        cursor ? [first + 1, cursor.date, cursor.id] : [first + 1],
      );
      const page = rows.slice(0, first);
      const last = page.at(-1);
      return {
        nodes: page.map(toRelease),
        endCursor: last ? encodeCursor(last.release_date, last.id) : null,
        hasNextPage: rows.length > first,
      };
    },

    async get(id: string): Promise<Release | null> {
      if (!isUuid(id)) return null;
      const { rows } = await db.query<ReleaseRow>(
        `SELECT ${COLUMNS} FROM releases WHERE id = $1 AND deleted_at IS NULL`,
        [id],
      );
      return rows[0] ? toRelease(rows[0]) : null;
    },

    async create(input: ReleaseInput): Promise<Release> {
      const columns = toColumns(input);
      const names = [...columns.keys()];
      const { rows } = await db.query<ReleaseRow>(
        `INSERT INTO releases (${names.join(", ")})
         VALUES (${names.map((_, index) => `$${index + 1}`).join(", ")})
         RETURNING ${COLUMNS}`,
        [...columns.values()],
      );
      return toRelease(rows[0]!);
    },

    async update(id: string, input: ReleaseInput): Promise<Release> {
      if (!isUuid(id)) throw notFound();
      const columns = toColumns(input);
      const assignments = [...columns.keys()].map((name, index) => `${name} = $${index + 2}`);
      const { rows } = await db.query<ReleaseRow>(
        `UPDATE releases SET ${[...assignments, "updated_at = now()"].join(", ")}
         WHERE id = $1 AND deleted_at IS NULL
         RETURNING ${COLUMNS}`,
        [id, ...columns.values()],
      );
      if (!rows[0]) throw notFound();
      return toRelease(rows[0]);
    },

    async delete(id: string): Promise<string> {
      if (!isUuid(id)) throw notFound();
      const { rowCount } = await db.query(
        "UPDATE releases SET deleted_at = now() WHERE id = $1 AND deleted_at IS NULL",
        [id],
      );
      if (!rowCount) throw notFound();
      return id;
    },
  };
}

export type ReleaseStore = ReturnType<typeof createReleaseStore>;
