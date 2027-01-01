/** A browser that blocks site data throws on every use of localStorage and sessionStorage: then null. */
export function withStorage<T>(use: () => T): T | null {
  try {
    return use();
  } catch {
    return null;
  }
}
