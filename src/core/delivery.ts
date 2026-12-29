import { outboxKey } from "./record.js";
import { createSafeStorage } from "./safe-storage.js";
import type { ConsentRecord, EndpointOptions } from "./types.js";

/** Records kept while the endpoint cannot be reached. Older ones are dropped. */
const MAX_QUEUED = 20;

/** Sends choices to the site, which can then keep its own proof of consent. */
export interface Delivery {
  /** Queues a record, then sends everything that is waiting. */
  send(record: ConsentRecord): Promise<void>;
  /** Sends what an earlier page could not send. */
  flush(): Promise<void>;
}

/** Whether another attempt can succeed: the server is busy, slow or broken. */
function isTemporary(status: number): boolean {
  return status >= 500 || status === 408 || status === 429;
}

/**
 * Creates the delivery queue. It never blocks or cancels a choice: failures only delay the recording.
 *
 * A record may arrive twice, for example from two tabs, so the server should use `id` as a unique key.
 */
export function createDelivery(storageKey: string, endpoint: string | EndpointOptions | undefined): Delivery {
  if (!endpoint) return { send: async () => {}, flush: async () => {} };

  const options = typeof endpoint === "string" ? { url: endpoint } : endpoint;
  const key = outboxKey(storageKey);
  const storage = createSafeStorage();
  let busy = false;

  function read(): ConsentRecord[] {
    try {
      const value = JSON.parse(storage.get(key) ?? "[]");
      return Array.isArray(value) ? value : [];
    } catch {
      return [];
    }
  }

  function write(records: ConsentRecord[]): void {
    storage.set(key, JSON.stringify(records));
  }

  /** Returns `false` when the record must stay in the queue. */
  async function post(record: ConsentRecord): Promise<boolean> {
    let body: string;
    try {
      body = JSON.stringify(options.transform ? options.transform(record) : record);
    } catch (error) {
      // It would fail again: keeping the record would block the next ones.
      console.error("[cookie-consent] `transform` threw, a consent record was not sent:", error);
      return true;
    }
    try {
      const response = await fetch(options.url, {
        method: options.method ?? "POST",
        headers: { "Content-Type": "application/json", ...options.headers },
        credentials: options.credentials ?? "same-origin",
        keepalive: true,
        body,
      });
      if (isTemporary(response.status)) return false;
      if (!response.ok) {
        console.error(`[cookie-consent] The endpoint rejected a consent record (HTTP ${response.status}).`);
      }
      return true;
    } catch {
      return false;
    }
  }

  /** Sends the queue in order. One run at a time is enough, because it also sends what is added meanwhile. */
  async function flush(): Promise<void> {
    if (busy) return;
    busy = true;
    for (let next = read()[0]; next; next = read()[0]) {
      const { id } = next;
      if (!(await post(next))) break;
      // Read again: a choice may have been queued during the request.
      write(read().filter((record) => record.id !== id));
    }
    busy = false;
  }

  return {
    flush,
    send(record) {
      write([...read(), record].slice(-MAX_QUEUED));
      return flush();
    },
  };
}
