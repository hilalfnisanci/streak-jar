export function createJarId() {
  return globalThis.crypto?.randomUUID?.() ?? `jar-${Date.now()}`;
}

export function isRoutableJarId(id: unknown): id is string {
  if (typeof id !== "string" || id === "") return false;

  try {
    return new URLSearchParams(`id=${encodeURIComponent(id)}`).get("id") === id;
  } catch {
    // encodeURIComponent rejects unpaired UTF-16 surrogates.
    return false;
  }
}
