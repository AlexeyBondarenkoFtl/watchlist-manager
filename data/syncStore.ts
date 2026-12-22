import { err, ok, type Result } from "../domain/error";

const DATABASE = "watchlist-sync";
const STORE = "state";
const KEY = "dropbox";

export type SyncedFile = {
  rev: string;
  contentHash: string;
};

export type FileConflict = {
  name: string;
  localText: string | null;
  remoteText: string | null;
  remoteRev: string | null;
  remoteHash: string | null;
};

export type DropboxTokens = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
};

export type SyncState = {
  tokens: DropboxTokens | null;
  cursor: string | null;
  files: Record<string, SyncedFile>;
  dirty: string[];
  removed: Record<string, string | null>;
  conflicts: Record<string, FileConflict>;
  choicePending: boolean;
  lastSyncedAt: number | null;
};

export function emptySyncState(): SyncState {
  return {
    tokens: null,
    cursor: null,
    files: {},
    dirty: [],
    removed: {},
    conflicts: {},
    choicePending: false,
    lastSyncedAt: null,
  };
}

export class SyncStore {
  private opened: Promise<IDBDatabase> | null = null;

  constructor(private readonly databaseName = DATABASE) {}

  async read(): Promise<Result<SyncState>> {
    try {
      const db = await this.database();
      const tx = db.transaction(STORE, "readonly");
      const value: unknown = await requestToPromise(tx.objectStore(STORE).get(KEY));
      await transactionDone(tx);
      return ok(parseState(value));
    } catch (caught) {
      return ioResult(caught);
    }
  }

  async write(state: SyncState): Promise<Result<void>> {
    try {
      const db = await this.database();
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(state, KEY);
      await transactionDone(tx);
      return ok(undefined);
    } catch (caught) {
      return ioResult(caught);
    }
  }

  async clear(): Promise<Result<void>> {
    return this.write(emptySyncState());
  }

  private database(): Promise<IDBDatabase> {
    if (this.opened === null) {
      this.opened = openDatabase(this.databaseName).catch((caught: unknown) => {
        this.opened = null;
        throw caught;
      });
    }
    return this.opened;
  }
}

function parseState(value: unknown): SyncState {
  const empty = emptySyncState();
  if (!isRecord(value)) {
    return empty;
  }
  return {
    tokens: parseTokens(value.tokens),
    cursor: typeof value.cursor === "string" ? value.cursor : null,
    files: parseFiles(value.files),
    dirty: parseNames(value.dirty),
    removed: parseRemoved(value.removed),
    conflicts: parseConflicts(value.conflicts),
    choicePending: value.choicePending === true,
    lastSyncedAt: typeof value.lastSyncedAt === "number" ? value.lastSyncedAt : null,
  };
}

function parseTokens(value: unknown): DropboxTokens | null {
  if (!isRecord(value)) {
    return null;
  }
  if (
    typeof value.accessToken !== "string" ||
    typeof value.refreshToken !== "string" ||
    typeof value.expiresAt !== "number"
  ) {
    return null;
  }
  return {
    accessToken: value.accessToken,
    refreshToken: value.refreshToken,
    expiresAt: value.expiresAt,
  };
}

function parseFiles(value: unknown): Record<string, SyncedFile> {
  const files: Record<string, SyncedFile> = {};
  if (!isRecord(value)) {
    return files;
  }
  for (const [name, entry] of Object.entries(value)) {
    if (!isRecord(entry) || typeof entry.rev !== "string" || typeof entry.contentHash !== "string") {
      continue;
    }
    files[name] = { rev: entry.rev, contentHash: entry.contentHash };
  }
  return files;
}

function parseNames(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const names: string[] = [];
  for (const item of value) {
    if (typeof item === "string") {
      names.push(item);
    }
  }
  return names;
}

function parseRemoved(value: unknown): Record<string, string | null> {
  const removed: Record<string, string | null> = {};
  if (!isRecord(value)) {
    return removed;
  }
  for (const [name, rev] of Object.entries(value)) {
    if (rev === null || typeof rev === "string") {
      removed[name] = rev;
    }
  }
  return removed;
}

function parseConflicts(value: unknown): Record<string, FileConflict> {
  const conflicts: Record<string, FileConflict> = {};
  if (!isRecord(value)) {
    return conflicts;
  }
  for (const [name, entry] of Object.entries(value)) {
    if (!isRecord(entry) || typeof entry.name !== "string") {
      continue;
    }
    conflicts[name] = {
      name: entry.name,
      localText: typeof entry.localText === "string" ? entry.localText : null,
      remoteText: typeof entry.remoteText === "string" ? entry.remoteText : null,
      remoteRev: typeof entry.remoteRev === "string" ? entry.remoteRev : null,
      remoteHash: typeof entry.remoteHash === "string" ? entry.remoteHash : null,
    };
  }
  return conflicts;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function openDatabase(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE)) {
        database.createObjectStore(STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("indexeddb"));
  });
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("indexeddb"));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("indexeddb"));
    tx.onabort = () => reject(tx.error ?? new Error("indexeddb"));
  });
}

function ioResult<T>(_caught: unknown): Result<T> {
  return err({ kind: "io" });
}
