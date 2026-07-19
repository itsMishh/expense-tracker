export function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw !== null ? (JSON.parse(raw) as T) : null;
  } catch {
    console.warn(`[storage] Could not read "${key}"`);
    return null;
  }
}

export function write<T>(key: string, value: T): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    console.warn(`[storage] Could not write "${key}"`);
    return false;
  }
}

export function remove(key: string): void {
  localStorage.removeItem(key);
}

export function wipe(keys: readonly string[]): void {
  keys.forEach(remove);
}
