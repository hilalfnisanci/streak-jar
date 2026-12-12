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

function readRawJarStorage() {
  const source = typeof window === "undefined"
    ? null
    : window.localStorage.getItem(JARS_STORAGE_KEY);

  try {
    const value: unknown = source === null ? null : JSON.parse(source);
    return { source, shelves: normalizeJarStorage(value) };
  } catch {
    return { source: null, shelves: { jars: [], completed: [] } };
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

type RejectedJar = { index: number; value: unknown };

function partitionJars(rows: unknown[]) {
  const valid: Jar[] = [];
  const rejected: RejectedJar[] = [];
  rows.forEach((row, index) => {
    if (hasRenderableJarFields(row)) {
      valid.push(row);
    } else {
      rejected.push({ index, value: row });
    }
  });
  return { valid, rejected };
}

function decodeJarStorage() {
  const { source, shelves } = readRawJarStorage();
  const active = partitionJars(shelves.jars);
  const completed = partitionJars(shelves.completed);
  return {
    source,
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

  const hasId = ({ value }: RejectedJar) =>
    value !== null && typeof value === "object" && "id" in value && value.id === id;
  return rejected.jars.some(hasId) || rejected.completed.some(hasId)
    ? { status: "unreadable" }
    : { status: "missing" };
}

// JSON.parse has already validated the source. Split only at this container's
// separators, without interpreting the text inside a member.
function splitJsonContainer(source: string): string[] {
  const parts: string[] = [];
  let start = 1;
  let depth = 0;
  let inString = false;
  for (let i = start; i < source.length - 1; i++) {
    const char = source[i];
    if (inString) {
      if (char === "\\") i++;
      else if (char === '"') inString = false;
    } else if (char === '"') {
      inString = true;
    } else if (char === "[" || char === "{") {
      depth++;
    } else if (char === "]" || char === "}") {
      depth--;
    } else if (depth === 0 && (char === "," || char === ":")) {
      parts.push(source.slice(start, i).trim());
      start = i + 1;
    }
  }
  const last = source.slice(start, -1).trim();
  if (last) parts.push(last);
  return parts;
}

function getShelfSources(source: string): Record<keyof JarStorage, string> {
  if (source.startsWith("[")) return { jars: source, completed: "[]" };

  const shelves = { jars: "[]", completed: "[]" };
  const properties = splitJsonContainer(source);
  for (let i = 0; i < properties.length; i += 2) {
    const key: unknown = JSON.parse(properties[i]);
    // Match JSON.parse's handling of escaped and duplicate property names.
    if (key === "jars" || key === "completed") shelves[key] = properties[i + 1];
  }
  return shelves;
}

function serializeShelf(valid: Jar[], rejected: RejectedJar[], source: string): string {
  if (!rejected.length) return JSON.stringify(valid);

  const rows = splitJsonContainer(source);
  const members = [
    ...valid.map((jar) => JSON.stringify(jar)),
    ...rejected.map(({ index }) => rows[index]),
  ];
  return "[" + members.join(",") + "]";
}

// Transform only the valid view. Rejected entries stay on their original
// shelf, in relative order, and are never exposed to ordinary writers.
export function updateJarStorage<T>(
  transform: (current: JarStorage) => { storage?: JarStorage; result: T },
): T {
  const { source, storage, rejected } = decodeJarStorage();
  const { storage: next, result } = transform(storage);
  if (next) {
    const shelves = source && (rejected.jars.length || rejected.completed.length)
      ? getShelfSources(source.trim())
      : { jars: "[]", completed: "[]" };
    const jars = serializeShelf(next.jars, rejected.jars, shelves.jars);
    const completed = serializeShelf(next.completed, rejected.completed, shelves.completed);
    window.localStorage.setItem(
      JARS_STORAGE_KEY,
      '{"jars":' + jars + ',"completed":' + completed + '}',
    );
  }
  return result;
}
