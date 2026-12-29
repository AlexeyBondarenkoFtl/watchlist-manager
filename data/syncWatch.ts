import { ok, type Result } from "../domain/index";
import { SETTINGS_FILE, type DropboxRemote, type UploadMode } from "./dropbox";
import type { IndexedDbMovieRepository } from "./indexedDb";
import { movieMap, pushMovie, recordMovieConflict } from "./syncMovies";
import type { SyncStore } from "./syncStore";
import { wait } from "./syncView";
import type { SyncReport } from "./syncedLibrary";


export type FlushPorts = {
  local: IndexedDbMovieRepository;
  remote: DropboxRemote;
  store: SyncStore;
  duringWork: <T>(work: () => Promise<Result<T>>) => Promise<Result<T>>;
  notifyStatus: () => void;
  markUnavailable: () => void;
};

export async function flushLocal(ports: FlushPorts): Promise<Result<void>> {
  return ports.duringWork(async () => {
    const state = await ports.store.read();
    if (!state.ok) {
      return state;
    }
    const local = await movieMap(ports.local);
    if (!local.ok) {
      return local;
    }
    for (const name of [...state.value.dirty]) {
      if (name === SETTINGS_FILE) {
        continue;
      }
      const text = local.value.get(name);
      if (text === undefined) {
        continue;
      }
      const synced = state.value.files[name];
      const mode: UploadMode = synced === undefined ? { kind: "add" } : { kind: "update", rev: synced.rev };
      const uploaded = await pushMovie(ports.remote, name, text, mode);
      if (!uploaded.ok) {
        if (uploaded.error.kind === "dropbox_unavailable") {
          ports.markUnavailable();
          ports.notifyStatus();
          return ok(undefined);
        }
        return uploaded;
      }
      if (uploaded.value === "conflict") {
        const remote = await ports.remote.download(name);
        if (!remote.ok) {
          return remote;
        }
        await recordMovieConflict(ports.remote, state.value, name, text, remote.value?.file ?? null);
      } else {
        state.value.files[name] = uploaded.value;
        state.value.dirty = state.value.dirty.filter((item) => item !== name);
      }
    }
    for (const [name, rev] of Object.entries(state.value.removed)) {
      const removed = await ports.remote.remove(name, rev);
      if (!removed.ok) {
        if (removed.error.kind === "dropbox_unavailable") {
          ports.markUnavailable();
          ports.notifyStatus();
          return ok(undefined);
        }
        return removed;
      }
      if (removed.value.kind === "conflict") {
        const remote = await ports.remote.download(name);
        if (!remote.ok) {
          return remote;
        }
        await recordMovieConflict(ports.remote, state.value, name, null, remote.value?.file ?? null);
      } else {
        delete state.value.removed[name];
        delete state.value.files[name];
      }
    }
    const written = await ports.store.write(state.value);
    if (written.ok) {
      ports.notifyStatus();
    }
    return written;
  });
}

export async function watchLoop(
  signal: AbortSignal,
  onChange: (report: SyncReport) => void,
  store: SyncStore,
  remote: DropboxRemote,
  sync: () => Promise<Result<SyncReport>>,
  notifyStatus: () => void,
): Promise<void> {
  while (!signal.aborted) {
    const state = await store.read();
    if (!state.ok || state.value.tokens === null || state.value.cursor === null || state.value.cursor === "") {
      await wait(2000, signal);
      continue;
    }
    const waited = await remote.longpoll(state.value.cursor, signal);
    if (signal.aborted) {
      return;
    }
    if (!waited.ok) {
      await wait(5000, signal);
      continue;
    }
    if (waited.value.backoff !== null) {
      await wait(waited.value.backoff * 1000, signal);
    }
    if (!waited.value.changes) {
      continue;
    }
    const continued = await remote.continueList(state.value.cursor);
    if (!continued.ok) {
      await wait(5000, signal);
      continue;
    }
    const synced = await sync();
    if (!synced.ok) {
      notifyStatus();
      await wait(5000, signal);
      continue;
    }
    if (synced.value.libraryChanged || synced.value.settingsChanged) {
      onChange(synced.value);
    }
  }
}
