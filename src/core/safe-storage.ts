/** Text storage that keeps working when the browser blocks local storage. */
export interface SafeStorage {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

/**
 * Creates a view of local storage that falls back to memory, key by key.
 *
 * Browsers throw on access in some private modes and when site data is blocked. The visitor's choice must
 * still hold for the page, so the memory copy takes over in that case.
 */
export function createSafeStorage(): SafeStorage {
  const memory = new Map<string, string>();
  return {
    get(key) {
      if (memory.has(key)) return memory.get(key)!;
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem(key, value);
        memory.delete(key);
      } catch {
        // Blocked or full: from now on the copy in memory is the right one for this page.
        memory.set(key, value);
      }
    },
  };
}
