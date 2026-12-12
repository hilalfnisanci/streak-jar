import { isRoutableJarId } from "./jar-id";

export const JARS_STORAGE_KEY = "streak-jar.jars";

export type MarbleEntry =
  | string
  | {
      date: string;
      at: string;
    };

export type Jar = {
  id: string;
  name: string;
  target: number;
  color: string;
  marbles: MarbleEntry[];
  createdAt: string;
  completedAt?: string;
};

export type JarStorage = {
  jars: Jar[];
  completed: Jar[];
};

type RawJarStorage = { jars: unknown[]; completed: unknown[] };

function normalizeJarStorage(value: unknown): RawJarStorage {
  // Legacy installs stored a bare active list.
  if (Array.isArray(value)) {
    return { jars: value, completed: [] };
  }

  if (value && typeof value === "object") {
    const { jars, completed } = value as Partial<RawJarStorage>;
    return {
      jars: Array.isArray(jars) ? jars : [],
      completed: Array.isArray(completed) ? completed : [],
    };
  }

  return { jars: [], completed: [] };
}

function readRawJarStorage(): RawJarStorage {
  const raw = typeof window === "undefined"
    ? null
    : window.localStorage.getItem(JARS_STORAGE_KEY);

  try {
    return normalizeJarStorage(raw === null ? null : JSON.parse(raw));
  } catch {
    return { jars: [], completed: [] };
  }
}

function hasRenderableJarFields(value: unknown): value is Jar {
  return (
    hasReminderJarFields(value) &&
    isRoutableJarId(value.id) &&
    value.marbles.every(
      (marble) =>
        typeof marble === "string" ||
        (marble !== null &&
          typeof marble === "object" &&
          typeof marble.date === "string" &&
          typeof marble.at === "string"),
    )
  );
}

function partitionJars(rows: unknown[]) {
  const valid: Jar[] = [];
  const rejected: unknown[] = [];
  for (const row of rows) {
    if (hasRenderableJarFields(row)) {
      valid.push(row);
    } else {
      rejected.push(row);
    }
  }
  return { valid, rejected };
}

function decodeJarStorage() {
  const raw = readRawJarStorage();
  const active = partitionJars(raw.jars);
  const completed = partitionJars(raw.completed);
  return {
    storage: { jars: active.valid, completed: completed.valid },
    rejected: { jars: active.rejected, completed: completed.rejected },
  };
}

export function loadJarStorage(): JarStorage {
  return decodeJarStorage().storage;
}

function hasReminderJarFields(value: unknown): value is Jar {
  if (!value || typeof value !== "object") return false;

  const jar = value as Partial<Jar>;
  return (
    typeof jar.id === "string" &&
    jar.id.length > 0 &&
    typeof jar.name === "string" &&
    typeof jar.color === "string" &&
    typeof jar.createdAt === "string" &&
    typeof jar.target === "number" &&
    Number.isFinite(jar.target) &&
    jar.target > 0 &&
    Array.isArray(jar.marbles) &&
    (jar.completedAt === undefined || typeof jar.completedAt === "string")
  );
}

// Unlike page reads, never treat invalid data as empty when deciding to notify.
export function readJarStorageForReminders(): JarStorage | null {
  try {
    const raw = window.localStorage.getItem(JARS_STORAGE_KEY);
    if (raw === null) return { jars: [], completed: [] };

    const value: unknown = JSON.parse(raw);
    const storage = Array.isArray(value) ? { jars: value, completed: [] } : value;
    if (
      storage &&
      typeof storage === "object" &&
      "jars" in storage &&
      "completed" in storage &&
      Array.isArray(storage.jars) &&
      Array.isArray(storage.completed) &&
      storage.jars.every(hasReminderJarFields) &&
      storage.completed.every(hasReminderJarFields)
    ) {
      return { jars: storage.jars, completed: storage.completed };
    }
  } catch {
    // Storage access or decoding failed; the scheduler must skip this check.
  }
  return null;
}

export function loadJars(): Jar[] {
  return loadJarStorage().jars;
}

export function loadCompletedJars(): Jar[] {
  return loadJarStorage().completed;
}

export type JarLookup =
  | { status: "found"; jar: Jar; shelf: keyof JarStorage }
  | { status: "unreadable" }
  | { status: "missing" };

export function findJarById(id: string): JarLookup {
  if (!id) return { status: "missing" };

  const { storage, rejected } = decodeJarStorage();
  const active = storage.jars.find((jar) => jar.id === id);
  if (active) return { status: "found", jar: active, shelf: "jars" };

  const completed = storage.completed.find((jar) => jar.id === id);
  if (completed) return { status: "found", jar: completed, shelf: "completed" };

  const hasId = (row: unknown) =>
    row !== null && typeof row === "object" && "id" in row && row.id === id;
  return rejected.jars.some(hasId) || rejected.completed.some(hasId)
    ? { status: "unreadable" }
    : { status: "missing" };
}

// Transform only the valid view. Rejected entries stay on their original
// shelf, in relative order, and are never exposed to ordinary writers.
export function updateJarStorage<T>(
  transform: (current: JarStorage) => { storage?: JarStorage; result: T },
): T {
  const { storage, rejected } = decodeJarStorage();
  const { storage: next, result } = transform(storage);
  if (next) {
    window.localStorage.setItem(
      JARS_STORAGE_KEY,
      JSON.stringify({
        jars: [...next.jars, ...rejected.jars],
        completed: [...next.completed, ...rejected.completed],
      }),
    );
  }
  return result;
}
