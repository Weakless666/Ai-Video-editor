/** Works in Node 19+ and browsers (renderer imports the core entry). */
export function newId(prefix = ""): string {
  return prefix + globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 12);
}
