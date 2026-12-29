/** Text storage that keeps working when the browser blocks local storage. */
export interface SafeStorage {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

/**
 * Creates a view of local storage with a copy in memory.
 *
 * Browsers throw on access in some private modes and when site data is blocked. The visitor's choice must
 * still hold for the page, so the memory copy takes over in that case.
 */
export function createSafeStorage(): SafeStorage {
  const memory = new Map<string, string>();
  return {
    get(key) {
      try {
        return localStorage.getItem(key);
      } catch {
        return memory.get(key) ?? null;
      }
    },
    set(key, value) {
      memory.set(key, value);
      try {
        localStorage.setItem(key, value);
      } catch {
        // Blocked or full: the copy in memory is enough for this page.
      }
    },
  };
}
