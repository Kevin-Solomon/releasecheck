const MAX_ENTRIES = 500;
const MAX_BYTES = 64 * 1024;
// Our own writes clear entries straight away. The time limit only covers changes
// made elsewhere, such as in the Supabase dashboard or by a second instance.
const TTL_MS = 5_000;

type Loaded = { text: string; tags: Set<string> } | null;
type Entry = { promise: Promise<Loaded>; tags: Set<string> | null; expires: number };

export class ResponseCache {
  #entries = new Map<string, Entry>();

  /** Returns the cached text, joining an identical load already in progress. A null load is never kept. */
  async get(key: string, load: () => Promise<Loaded>): Promise<string | null> {
    const existing = this.#entries.get(key);
    if (existing && existing.expires > Date.now()) return (await existing.promise)?.text ?? null;

    const entry: Entry = { promise: load(), tags: null, expires: Date.now() + TTL_MS };
    this.#entries.delete(key);
    this.#entries.set(key, entry);
    if (this.#entries.size > MAX_ENTRIES) this.#entries.delete(this.#entries.keys().next().value!);

    let loaded: Loaded = null;
    try {
      loaded = await entry.promise;
    } finally {
      const keep = loaded !== null && loaded.text.length <= MAX_BYTES;
      if (loaded && keep) entry.tags = loaded.tags;
      else if (this.#entries.get(key) === entry) this.#entries.delete(key);
    }
    return loaded?.text ?? null;
  }

  /** Drops everything that depends on a tag, plus loads in progress, which may have read the old data. */
  invalidate(...tags: string[]): void {
    for (const [key, entry] of this.#entries) {
      if (!entry.tags || tags.some((tag) => entry.tags!.has(tag))) this.#entries.delete(key);
    }
  }
}
