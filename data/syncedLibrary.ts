import { err, ok, type Result } from "../domain/error";
import type { LibraryArchive, LibraryDocument } from "../domain/archive";
import type { FanartAccess, FanartSettings, KinopoiskAccess, KinopoiskSettings } from "../domain/index";
import type { Movie, MovieId, MovieRevision, NewMovie } from "../domain/movie";
import type { Rarity } from "../domain/rarity";
import type { MovieList, MovieRepository } from "../domain/repository";
import { contentHash } from "./contentHash";
import {
  DropboxClient,
  SETTINGS_FILE,
  beginDropboxAuth,
  clearPkceSession,
  exchangeDropboxCode,
  movieRootName,
  readPkceSession,
  refreshDropboxToken,
  type DropboxRemote,
  type RemoteFile,
  type UploadMode,
} from "./dropbox";
import { IndexedDbMovieRepository } from "./indexedDb";
import { allocateFileName } from "./markdown";
import {
  parseSettingsDocument,
  renderSettingsDocument,
  sameSettings,
} from "./settingsDocument";
import {
  SyncStore,
  emptySyncState,
  type FileConflict,
  type SyncState,
} from "./syncStore";

export type LibraryChoice = "merge" | "local" | "remote";
export type ConflictChoice = "local" | "remote" | "both";

export type DropboxConflict = {
  name: string;
  localText: string | null;
  remoteText: string | null;
};

export type DropboxActivity = "idle" | "syncing";
export type DropboxProblem = "dropbox_auth" | "dropbox_unavailable" | "io";

export type DropboxLink = {
  link: "off" | "on" | "auth";
  choicePending: boolean;
  conflicts: DropboxConflict[];
  activity: DropboxActivity;
  pending: number;
  lastSyncedAt: number | null;
  problem: DropboxProblem | null;
};

export type SyncReport = {
  libraryChanged: boolean;
  settingsChanged: boolean;
};

export class SyncedMovieRepository implements MovieRepository, LibraryArchive, KinopoiskSettings, FanartSettings {
  private tail: Promise<void> = Promise.resolve();
  private applyingRemote = false;
  private watchStop: AbortController | null = null;
  private work = 0;
  private flushTimer: ReturnType<typeof setTimeout> | 0 = 0;
  // Rating and rarity often land together. One upload after a short pause covers both.
  private readonly flushWait = 400;
  private activity: DropboxActivity = "idle";
  private problem: DropboxProblem | null = null;
  private readonly statusListeners = new Set<() => void>();
  private readonly remote: DropboxRemote;

  constructor(
    private readonly local = new IndexedDbMovieRepository(),
    private readonly store = new SyncStore(),
    remote?: DropboxRemote,
  ) {
    this.remote = remote ?? new DropboxClient(() => this.accessToken());
  }

  list(): Promise<Result<MovieList>> {
    return this.enqueue(() => this.local.list());
  }

  add(movie: NewMovie): Promise<Result<Movie>> {
    return this.enqueue(() => this.afterWrite(this.local.add(movie), (saved) => saved.id.asStr()));
  }

  setWatched(id: MovieId, watched: boolean): Promise<Result<Movie>> {
    return this.enqueue(() => this.afterWrite(this.local.setWatched(id, watched), () => id.asStr()));
  }

  revise(id: MovieId, revision: MovieRevision): Promise<Result<Movie>> {
    return this.enqueue(() => this.afterWrite(this.local.revise(id, revision), () => id.asStr()));
  }

  remove(id: MovieId): Promise<Result<void>> {
    return this.enqueue(async () => {
      const name = id.asStr();
      const before = await this.documentText(name);
      const removed = await this.local.remove(id);
      if (!removed.ok) {
        return removed;
      }
      await this.noteRemoved(name, before);
      return removed;
    });
  }

  setRating(id: MovieId, score: number | null): Promise<Result<Movie>> {
    return this.enqueue(() => this.afterWrite(this.local.setRating(id, score), () => id.asStr()));
  }

  setRarity(id: MovieId, rarity: Rarity | null): Promise<Result<Movie>> {
    return this.enqueue(() => this.afterWrite(this.local.setRarity(id, rarity), () => id.asStr()));
  }

  fillPoster(movie: Movie, url: string): Promise<Result<boolean>> {
    return this.enqueue(async () => {
      const filled = await this.local.fillPoster(movie, url);
      if (filled.ok && filled.value) {
        await this.noteDirty(movie.id.asStr());
      }
      return filled;
    });
  }

  fillImdbId(movie: Movie, imdbId: string): Promise<Result<boolean>> {
    return this.enqueue(async () => {
      const filled = await this.local.fillImdbId(movie, imdbId);
      if (filled.ok && filled.value) {
        await this.noteDirty(movie.id.asStr());
      }
      return filled;
    });
  }

  fillKinopoiskUrl(movie: Movie, url: string): Promise<Result<boolean>> {
    return this.enqueue(async () => {
      const filled = await this.local.fillKinopoiskUrl(movie, url);
      if (filled.ok && filled.value) {
        await this.noteDirty(movie.id.asStr());
      }
      return filled;
    });
  }

  fillAlternativePoster(movie: Movie, url: string): Promise<Result<boolean>> {
    return this.enqueue(async () => {
      const filled = await this.local.fillAlternativePoster(movie, url);
      if (filled.ok && filled.value) {
        await this.noteDirty(movie.id.asStr());
      }
      return filled;
    });
  }

  replace(documents: LibraryDocument[]): Promise<Result<void>> {
    return this.enqueue(async () => {
      const previous = await this.local.readAll();
      const replaced = await this.local.replace(documents);
      if (!replaced.ok) {
        return replaced;
      }
      if (previous.ok) {
        const kept = new Set(documents.map((document) => document.name));
        for (const document of previous.value) {
          if (!kept.has(document.name)) {
            await this.noteRemoved(document.name, document.text);
          }
        }
      }
      for (const document of documents) {
        await this.noteDirty(document.name);
      }
      return replaced;
    });
  }

  readAll(): Promise<Result<LibraryDocument[]>> {
    return this.enqueue(() => this.local.readAll());
  }

  readAccess(): Promise<Result<KinopoiskAccess | null>> {
    return this.enqueue(() => this.local.readAccess());
  }

  saveAccess(access: KinopoiskAccess | null): Promise<Result<void>> {
    return this.enqueue(async () => {
      const saved = await this.local.saveAccess(access);
      if (!saved.ok) {
        return saved;
      }
      await this.noteDirty(SETTINGS_FILE);
      return saved;
    });
  }

  readFanart(): Promise<Result<FanartAccess | null>> {
    return this.enqueue(() => this.local.readFanart());
  }

  saveFanart(access: FanartAccess | null): Promise<Result<void>> {
    return this.enqueue(async () => {
      const saved = await this.local.saveFanart(access);
      if (!saved.ok) {
        return saved;
      }
      await this.noteDirty(SETTINGS_FILE);
      return saved;
    });
  }

  status(): Promise<Result<DropboxLink>> {
    // Status skips the write queue so the page can see that sync is still running.
    return this.statusNow();
  }

  beginConnect(origin: string): Promise<Result<string>> {
    return beginDropboxAuth(origin);
  }

  finishConnect(search: string): Promise<Result<DropboxLink>> {
    return this.enqueue(() => this.finishConnectNow(search));
  }

  disconnect(): Promise<Result<void>> {
    return this.enqueue(() => this.disconnectNow());
  }

  sync(): Promise<Result<SyncReport>> {
    return this.enqueue(() => this.syncNow(true));
  }

  chooseLibrary(choice: LibraryChoice): Promise<Result<SyncReport>> {
    return this.enqueue(() => this.chooseLibraryNow(choice));
  }

  resolveConflict(name: string, choice: ConflictChoice): Promise<Result<SyncReport>> {
    return this.enqueue(() => this.resolveConflictNow(name, choice));
  }

  watch(onChange: (report: SyncReport) => void): () => void {
    this.watchStop?.abort();
    const stop = new AbortController();
    this.watchStop = stop;
    void this.watchLoop(stop.signal, onChange);
    return () => {
      stop.abort();
      if (this.watchStop === stop) {
        this.watchStop = null;
      }
    };
  }

  watchStatus(onStatus: () => void): () => void {
    this.statusListeners.add(onStatus);
    return () => {
      this.statusListeners.delete(onStatus);
    };
  }

  private enqueue<T>(work: () => Promise<T>): Promise<T> {
    const run = this.tail.then(work, work);
    this.tail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async afterWrite<T>(
    work: Promise<Result<T>>,
    nameOf: (value: T) => string,
  ): Promise<Result<T>> {
    const saved = await work;
    if (saved.ok) {
      await this.noteDirty(nameOf(saved.value));
    }
    return saved;
  }

  private async statusNow(): Promise<Result<DropboxLink>> {
    const state = await this.store.read();
    if (!state.ok) {
      return state;
    }
    return ok(linkOf(state.value, this.activity, this.problem));
  }

  private async finishConnectNow(search: string): Promise<Result<DropboxLink>> {
    return this.duringWork(async () => {
      const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
      const session = readPkceSession();
      clearPkceSession();
      if (params.get("error") !== null || session === null) {
        return err({ kind: "dropbox_auth" });
      }
      const code = params.get("code");
      const state = params.get("state");
      if (code === null || state !== session.state) {
        return err({ kind: "dropbox_auth" });
      }
      const tokens = await exchangeDropboxCode(code, session);
      if (!tokens.ok) {
        return tokens;
      }
      const current = await this.store.read();
      if (!current.ok) {
        return current;
      }
      const next = emptySyncState();
      next.tokens = tokens.value;
      const written = await this.store.write(next);
      if (!written.ok) {
        return written;
      }
      const synced = await this.syncNow(true);
      if (!synced.ok) {
        return synced;
      }
      return this.statusNow();
    });
  }

  private async disconnectNow(): Promise<Result<void>> {
    this.cancelFlush();
    const state = await this.store.read();
    if (state.ok && state.value.tokens !== null && !state.value.choicePending) {
      await this.flushLocal();
    }
    if (state.ok && state.value.tokens !== null) {
      await this.remote.revoke();
    }
    this.watchStop?.abort();
    this.watchStop = null;
    this.problem = null;
    this.activity = "idle";
    this.work = 0;
    const cleared = await this.store.clear();
    this.notifyStatus();
    return cleared;
  }

  private async syncNow(allowAuto: boolean): Promise<Result<SyncReport>> {
    this.cancelFlush();
    return this.duringWork(async () => {
      const state = await this.store.read();
      if (!state.ok) {
        return state;
      }
      if (state.value.tokens === null) {
        return ok({ libraryChanged: false, settingsChanged: false });
      }
      if (state.value.choicePending) {
        return ok({ libraryChanged: false, settingsChanged: false });
      }
      if (allowAuto && Object.keys(state.value.files).length === 0 && !state.value.choicePending) {
        const decided = await this.decideFirstSync(state.value);
        if (!decided.ok) {
          return decided;
        }
        if (decided.value.choicePending) {
          this.notifyStatus();
          return ok({ libraryChanged: false, settingsChanged: false });
        }
      }
      return this.reconcile();
    });
  }

  private async decideFirstSync(state: SyncState): Promise<Result<SyncState>> {
    const local = await this.movieMap();
    if (!local.ok) {
      return local;
    }
    const listed = await this.remote.list();
    if (!listed.ok) {
      return listed;
    }
    const remoteMovies = listed.value.files.filter((file) => movieRootName(file.name));
    state.cursor = listed.value.cursor;
    if (local.value.size === 0 && remoteMovies.length === 0) {
      return this.saveState(state);
    }
    if (local.value.size === 0 || remoteMovies.length === 0) {
      return this.saveState(state);
    }
    if (await sameMovieSets(local.value, remoteMovies, this.remote)) {
      return this.saveState(state);
    }
    state.choicePending = true;
    return this.saveState(state);
  }

  private async chooseLibraryNow(choice: LibraryChoice): Promise<Result<SyncReport>> {
    return this.duringWork(async () => {
      const state = await this.store.read();
      if (!state.ok) {
        return state;
      }
      if (state.value.tokens === null) {
        return err({ kind: "dropbox_auth" });
      }
      const before = await this.snapshot();
      if (!before.ok) {
        return before;
      }
      if (choice === "remote") {
        const pulled = await this.replaceLocalFromRemote();
        if (!pulled.ok) {
          return pulled;
        }
      } else if (choice === "local") {
        const pushed = await this.replaceRemoteFromLocal();
        if (!pushed.ok) {
          return pushed;
        }
      }
      const current = await this.store.read();
      if (!current.ok) {
        return current;
      }
      current.value.choicePending = false;
      const saved = await this.store.write(current.value);
      if (!saved.ok) {
        return saved;
      }
      const reconciled = await this.reconcile();
      if (!reconciled.ok) {
        return reconciled;
      }
      return this.reportSince(before.value);
    });
  }

  private async resolveConflictNow(name: string, choice: ConflictChoice): Promise<Result<SyncReport>> {
    return this.duringWork(async () => {
      const state = await this.store.read();
      if (!state.ok) {
        return state;
      }
      const conflict = state.value.conflicts[name];
      if (conflict === undefined) {
        return this.reportSince({ movies: "", settings: "" });
      }
      const before = await this.snapshot();
      if (!before.ok) {
        return before;
      }
      if (name === SETTINGS_FILE) {
        const resolved = await this.resolveSettingsConflict(state.value, conflict, choice);
        if (!resolved.ok) {
          return resolved;
        }
      } else if (choice === "remote") {
        const applied = await this.writeLocalMovie(name, conflict.remoteText);
        if (!applied.ok) {
          return applied;
        }
        if (conflict.remoteRev !== null && conflict.remoteHash !== null) {
          state.value.files[name] = { rev: conflict.remoteRev, contentHash: conflict.remoteHash };
        } else {
          delete state.value.files[name];
        }
      } else if (choice === "local") {
        const pushed = await this.forceLocalMovie(name, conflict);
        if (!pushed.ok) {
          return pushed;
        }
        Object.assign(state.value.files, pushed.value);
      } else {
        const kept = await this.keepBothMovies(name, conflict);
        if (!kept.ok) {
          return kept;
        }
      }
      delete state.value.conflicts[name];
      state.value.dirty = state.value.dirty.filter((item) => item !== name);
      delete state.value.removed[name];
      const written = await this.store.write(state.value);
      if (!written.ok) {
        return written;
      }
      const reconciled = await this.reconcile();
      if (!reconciled.ok) {
        return reconciled;
      }
      return this.reportSince(before.value);
    });
  }

  private async reconcile(): Promise<Result<SyncReport>> {
    const before = await this.snapshot();
    if (!before.ok) {
      return before;
    }
    const flushed = await this.flushLocal();
    if (!flushed.ok) {
      return flushed;
    }
    const listed = await this.remote.list();
    if (!listed.ok) {
      return listed;
    }
    const state = await this.store.read();
    if (!state.ok) {
      return state;
    }
    state.value.cursor = listed.value.cursor;
    const remoteMovies = new Map<string, RemoteFile>();
    let remoteSettings: RemoteFile | null = null;
    for (const file of listed.value.files) {
      if (movieRootName(file.name)) {
        remoteMovies.set(file.name, file);
      } else if (file.name === SETTINGS_FILE) {
        remoteSettings = file;
      }
    }
    const movies = await this.reconcileMovies(state.value, remoteMovies);
    if (!movies.ok) {
      return movies;
    }
    const settings = await this.reconcileSettings(state.value, remoteSettings);
    if (!settings.ok) {
      return settings;
    }
    state.value.lastSyncedAt = Date.now();
    this.problem = null;
    const saved = await this.store.write(state.value);
    if (!saved.ok) {
      return saved;
    }
    this.notifyStatus();
    return this.reportSince(before.value);
  }

  private async reconcileMovies(
    state: SyncState,
    remoteMovies: Map<string, RemoteFile>,
  ): Promise<Result<void>> {
    const local = await this.movieMap();
    if (!local.ok) {
      return local;
    }
    const names = new Set([...local.value.keys(), ...remoteMovies.keys(), ...Object.keys(state.files)]);
    this.applyingRemote = true;
    try {
      for (const name of names) {
        if (state.conflicts[name] !== undefined) {
          continue;
        }
        const localText = local.value.get(name) ?? null;
        const remote = remoteMovies.get(name) ?? null;
        const synced = state.files[name];
        if (localText !== null && remote !== null) {
          const localHash = await contentHash(localText);
          if (localHash === remote.contentHash) {
            state.files[name] = { rev: remote.rev, contentHash: remote.contentHash };
            state.dirty = state.dirty.filter((item) => item !== name);
            continue;
          }
          if (synced === undefined) {
            await this.recordMovieConflict(state, name, localText, remote);
            continue;
          }
          const localDirty = localHash !== synced.contentHash;
          const remoteDirty = remote.rev !== synced.rev;
          if (localDirty && remoteDirty) {
            await this.recordMovieConflict(state, name, localText, remote);
            continue;
          }
          if (remoteDirty) {
            const downloaded = await this.remote.download(name);
            if (!downloaded.ok) {
              return downloaded;
            }
            if (downloaded.value !== null) {
              const written = await this.writeLocalMovie(name, downloaded.value.text);
              if (!written.ok) {
                return written;
              }
              state.files[name] = {
                rev: downloaded.value.file.rev,
                contentHash: downloaded.value.file.contentHash,
              };
              local.value.set(name, downloaded.value.text);
            }
            continue;
          }
          const uploaded = await this.pushMovie(name, localText, { kind: "update", rev: synced.rev });
          if (!uploaded.ok) {
            return uploaded;
          }
          if (uploaded.value === "conflict") {
            await this.recordMovieConflict(state, name, localText, remote);
          } else {
            state.files[name] = uploaded.value;
            state.dirty = state.dirty.filter((item) => item !== name);
          }
          continue;
        }
        if (localText !== null && remote === null) {
          const localHash = await contentHash(localText);
          if (synced !== undefined && localHash === synced.contentHash) {
            const dropped = await this.writeLocalMovie(name, null);
            if (!dropped.ok) {
              return dropped;
            }
            delete state.files[name];
            local.value.delete(name);
            continue;
          }
          if (synced !== undefined && localHash !== synced.contentHash) {
            await this.recordMovieConflict(state, name, localText, null);
            continue;
          }
          const uploaded = await this.pushMovie(name, localText, { kind: "add" });
          if (!uploaded.ok) {
            return uploaded;
          }
          if (uploaded.value === "conflict") {
            const current = await this.remote.download(name);
            if (!current.ok) {
              return current;
            }
            await this.recordMovieConflict(state, name, localText, current.value?.file ?? null);
          } else {
            state.files[name] = uploaded.value;
            state.dirty = state.dirty.filter((item) => item !== name);
          }
          continue;
        }
        if (localText === null && remote !== null) {
          if (state.removed[name] !== undefined) {
            const expected = state.removed[name];
            if (expected === null || expected === remote.rev) {
              const removed = await this.remote.remove(name, remote.rev);
              if (!removed.ok) {
                return removed;
              }
              if (removed.value.kind === "conflict") {
                await this.recordMovieConflict(state, name, null, remote);
              } else {
                delete state.removed[name];
                delete state.files[name];
              }
            } else {
              await this.recordMovieConflict(state, name, null, remote);
            }
            continue;
          }
          const downloaded = await this.remote.download(name);
          if (!downloaded.ok) {
            return downloaded;
          }
          if (downloaded.value !== null) {
            const written = await this.writeLocalMovie(name, downloaded.value.text);
            if (!written.ok) {
              return written;
            }
            state.files[name] = {
              rev: downloaded.value.file.rev,
              contentHash: downloaded.value.file.contentHash,
            };
            local.value.set(name, downloaded.value.text);
          }
        }
      }
    } finally {
      this.applyingRemote = false;
    }
    return ok(undefined);
  }

  private async reconcileSettings(
    state: SyncState,
    remote: RemoteFile | null,
  ): Promise<Result<void>> {
    if (state.conflicts[SETTINGS_FILE] !== undefined) {
      return ok(undefined);
    }
    const local = await this.localSettings();
    if (!local.ok) {
      return local;
    }
    const localText = renderSettingsDocument(null, local.value.kinopoisk, local.value.fanart);
    const localEmpty = local.value.kinopoisk === null && local.value.fanart === null;
    const synced = state.files[SETTINGS_FILE];
    if (remote === null) {
      if (localEmpty) {
        delete state.files[SETTINGS_FILE];
        return ok(undefined);
      }
      const uploaded = await this.pushSettings(localText, synced === undefined ? { kind: "add" } : { kind: "update", rev: synced.rev });
      if (!uploaded.ok) {
        return uploaded;
      }
      if (uploaded.value === "conflict") {
        const downloaded = await this.remote.download(SETTINGS_FILE);
        if (!downloaded.ok) {
          return downloaded;
        }
        this.recordSettingsConflict(state, localText, downloaded.value);
      } else {
        state.files[SETTINGS_FILE] = uploaded.value;
        state.dirty = state.dirty.filter((item) => item !== SETTINGS_FILE);
      }
      return ok(undefined);
    }
    const downloaded = await this.remote.download(SETTINGS_FILE);
    if (!downloaded.ok) {
      return downloaded;
    }
    if (downloaded.value === null) {
      return ok(undefined);
    }
    const remoteDoc = parseSettingsDocument(downloaded.value.text);
    if (remoteDoc === null) {
      return ok(undefined);
    }
    const remoteEmpty = remoteDoc.kinopoisk === null && remoteDoc.fanart === null;
    if (sameSettings(local.value, remoteDoc) && (localEmpty ? downloaded.value.text.trim() === "{}" || remoteEmpty : true)) {
      if (sameSettings(local.value, remoteDoc)) {
        state.files[SETTINGS_FILE] = {
          rev: downloaded.value.file.rev,
          contentHash: downloaded.value.file.contentHash,
        };
        state.dirty = state.dirty.filter((item) => item !== SETTINGS_FILE);
        if (!localEmpty || remoteEmpty) {
          return ok(undefined);
        }
      }
    }
    if (sameSettings(local.value, remoteDoc)) {
      state.files[SETTINGS_FILE] = {
        rev: downloaded.value.file.rev,
        contentHash: downloaded.value.file.contentHash,
      };
      return ok(undefined);
    }
    if (localEmpty && !remoteEmpty) {
      const saved = await this.saveLocalSettings(remoteDoc.kinopoisk, remoteDoc.fanart);
      if (!saved.ok) {
        return saved;
      }
      state.files[SETTINGS_FILE] = {
        rev: downloaded.value.file.rev,
        contentHash: downloaded.value.file.contentHash,
      };
      return ok(undefined);
    }
    if (!localEmpty && remoteEmpty && synced === undefined) {
      const uploaded = await this.pushSettings(
        renderSettingsDocument(remoteDoc, local.value.kinopoisk, local.value.fanart),
        { kind: "update", rev: downloaded.value.file.rev },
      );
      if (!uploaded.ok) {
        return uploaded;
      }
      if (uploaded.value !== "conflict") {
        state.files[SETTINGS_FILE] = uploaded.value;
      }
      return ok(undefined);
    }
    const localHash = await contentHash(localText);
    const localDirty = synced === undefined ? !localEmpty : localHash !== synced.contentHash && !sameSettings(local.value, remoteDoc);
    const remoteDirty = synced === undefined ? true : downloaded.value.file.rev !== synced.rev;
    if ((synced !== undefined && localDirty && remoteDirty) || (synced === undefined && !localEmpty && !remoteEmpty)) {
      this.recordSettingsConflict(state, localText, downloaded.value);
      return ok(undefined);
    }
    if (remoteDirty || synced === undefined) {
      const saved = await this.saveLocalSettings(remoteDoc.kinopoisk, remoteDoc.fanart);
      if (!saved.ok) {
        return saved;
      }
      state.files[SETTINGS_FILE] = {
        rev: downloaded.value.file.rev,
        contentHash: downloaded.value.file.contentHash,
      };
      return ok(undefined);
    }
    const uploaded = await this.pushSettings(
      renderSettingsDocument(remoteDoc, local.value.kinopoisk, local.value.fanart),
      { kind: "update", rev: downloaded.value.file.rev },
    );
    if (!uploaded.ok) {
      return uploaded;
    }
    if (uploaded.value === "conflict") {
      this.recordSettingsConflict(state, localText, downloaded.value);
    } else {
      state.files[SETTINGS_FILE] = uploaded.value;
      state.dirty = state.dirty.filter((item) => item !== SETTINGS_FILE);
    }
    return ok(undefined);
  }

  private async flushLocal(): Promise<Result<void>> {
    return this.duringWork(async () => {
      const state = await this.store.read();
      if (!state.ok) {
        return state;
      }
      const local = await this.movieMap();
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
        const uploaded = await this.pushMovie(name, text, mode);
        if (!uploaded.ok) {
          if (uploaded.error.kind === "dropbox_unavailable") {
            this.problem = "dropbox_unavailable";
            this.notifyStatus();
            return ok(undefined);
          }
          return uploaded;
        }
        if (uploaded.value === "conflict") {
          const remote = await this.remote.download(name);
          if (!remote.ok) {
            return remote;
          }
          await this.recordMovieConflict(state.value, name, text, remote.value?.file ?? null);
        } else {
          state.value.files[name] = uploaded.value;
          state.value.dirty = state.value.dirty.filter((item) => item !== name);
        }
      }
      for (const [name, rev] of Object.entries(state.value.removed)) {
        const removed = await this.remote.remove(name, rev);
        if (!removed.ok) {
          if (removed.error.kind === "dropbox_unavailable") {
            this.problem = "dropbox_unavailable";
            this.notifyStatus();
            return ok(undefined);
          }
          return removed;
        }
        if (removed.value.kind === "conflict") {
          const remote = await this.remote.download(name);
          if (!remote.ok) {
            return remote;
          }
          await this.recordMovieConflict(state.value, name, null, remote.value?.file ?? null);
        } else {
          delete state.value.removed[name];
          delete state.value.files[name];
        }
      }
      const written = await this.store.write(state.value);
      if (written.ok) {
        this.notifyStatus();
      }
      return written;
    });
  }

  private async noteDirty(name: string): Promise<void> {
    if (this.applyingRemote) {
      return;
    }
    const state = await this.store.read();
    if (!state.ok || state.value.tokens === null || state.value.choicePending) {
      if (state.ok && state.value.tokens !== null && !state.value.dirty.includes(name)) {
        state.value.dirty.push(name);
        await this.store.write(state.value);
        this.notifyStatus();
      }
      return;
    }
    if (!state.value.dirty.includes(name)) {
      state.value.dirty.push(name);
    }
    delete state.value.removed[name];
    await this.store.write(state.value);
    this.notifyStatus();
    if (name === SETTINGS_FILE) {
      this.cancelFlush();
      await this.flushLocal();
      await this.reconcile();
      return;
    }
    this.scheduleFlush();
  }

  private async noteRemoved(name: string, _previous: string | null): Promise<void> {
    if (this.applyingRemote) {
      return;
    }
    const state = await this.store.read();
    if (!state.ok || state.value.tokens === null) {
      return;
    }
    state.value.removed[name] = state.value.files[name]?.rev ?? null;
    state.value.dirty = state.value.dirty.filter((item) => item !== name);
    await this.store.write(state.value);
    this.notifyStatus();
    if (!state.value.choicePending) {
      this.scheduleFlush();
    }
  }

  private scheduleFlush(): void {
    this.cancelFlush();
    this.flushTimer = setTimeout(() => {
      this.flushTimer = 0;
      void this.enqueue(() => this.flushLocal());
    }, this.flushWait);
  }

  private cancelFlush(): void {
    if (this.flushTimer === 0) {
      return;
    }
    clearTimeout(this.flushTimer);
    this.flushTimer = 0;
  }

  private async pushMovie(
    name: string,
    text: string,
    mode: UploadMode,
  ): Promise<Result<RemoteFile | "conflict">> {
    const uploaded = await this.remote.upload(name, text, mode);
    if (!uploaded.ok) {
      return uploaded;
    }
    if (uploaded.value.kind === "conflict") {
      return ok("conflict");
    }
    return ok(uploaded.value.file);
  }

  private async pushSettings(
    text: string,
    mode: UploadMode,
  ): Promise<Result<RemoteFile | "conflict">> {
    return this.pushMovie(SETTINGS_FILE, text, mode);
  }

  private async recordMovieConflict(
    state: SyncState,
    name: string,
    localText: string | null,
    remote: RemoteFile | null,
  ): Promise<void> {
    let remoteText: string | null = null;
    let remoteRev: string | null = remote?.rev ?? null;
    let remoteHash: string | null = remote?.contentHash ?? null;
    if (remote !== null) {
      const downloaded = await this.remote.download(name);
      if (downloaded.ok && downloaded.value !== null) {
        remoteText = downloaded.value.text;
        remoteRev = downloaded.value.file.rev;
        remoteHash = downloaded.value.file.contentHash;
      }
    }
    state.conflicts[name] = { name, localText, remoteText, remoteRev, remoteHash };
  }

  private recordSettingsConflict(
    state: SyncState,
    localText: string,
    remote: { text: string; file: RemoteFile } | null,
  ): void {
    state.conflicts[SETTINGS_FILE] = {
      name: SETTINGS_FILE,
      localText,
      remoteText: remote?.text ?? null,
      remoteRev: remote?.file.rev ?? null,
      remoteHash: remote?.file.contentHash ?? null,
    };
  }

  private async resolveSettingsConflict(
    state: SyncState,
    conflict: FileConflict,
    choice: ConflictChoice,
  ): Promise<Result<void>> {
    if (choice === "remote") {
      const parsed = conflict.remoteText === null ? null : parseSettingsDocument(conflict.remoteText);
      const saved = await this.saveLocalSettings(parsed?.kinopoisk ?? null, parsed?.fanart ?? null);
      if (!saved.ok) {
        return saved;
      }
      if (conflict.remoteRev !== null && conflict.remoteHash !== null) {
        state.files[SETTINGS_FILE] = { rev: conflict.remoteRev, contentHash: conflict.remoteHash };
      }
      return ok(undefined);
    }
    const local = await this.localSettings();
    if (!local.ok) {
      return local;
    }
    const remoteDoc = conflict.remoteText === null ? null : parseSettingsDocument(conflict.remoteText);
    const text = renderSettingsDocument(remoteDoc, local.value.kinopoisk, local.value.fanart);
    const mode: UploadMode =
      conflict.remoteRev === null ? { kind: "add" } : { kind: "overwrite" };
    const uploaded = await this.pushSettings(text, mode);
    if (!uploaded.ok) {
      return uploaded;
    }
    if (uploaded.value !== "conflict") {
      state.files[SETTINGS_FILE] = uploaded.value;
    }
    return ok(undefined);
  }

  private async forceLocalMovie(
    name: string,
    conflict: FileConflict,
  ): Promise<Result<Record<string, { rev: string; contentHash: string }>>> {
    if (conflict.localText === null) {
      const removed = await this.remote.remove(name, conflict.remoteRev);
      if (!removed.ok) {
        return removed;
      }
      return ok({});
    }
    const mode: UploadMode = conflict.remoteRev === null ? { kind: "add" } : { kind: "overwrite" };
    const uploaded = await this.pushMovie(name, conflict.localText, mode);
    if (!uploaded.ok) {
      return uploaded;
    }
    if (uploaded.value === "conflict") {
      return err({ kind: "dropbox_unavailable" });
    }
    return ok({ [name]: uploaded.value });
  }

  private async keepBothMovies(name: string, conflict: FileConflict): Promise<Result<void>> {
    if (conflict.localText === null || conflict.remoteText === null) {
      const kept = conflict.localText ?? conflict.remoteText;
      const applied = await this.writeLocalMovie(name, kept);
      if (!applied.ok) {
        return applied;
      }
      if (kept !== null) {
        const uploaded = await this.pushMovie(name, kept, { kind: "overwrite" });
        if (!uploaded.ok) {
          return uploaded;
        }
      }
      return ok(undefined);
    }
    const local = await this.movieMap();
    if (!local.ok) {
      return local;
    }
    const names = new Set(local.value.keys());
    const copy = allocateFileName(names, name.endsWith(".md") ? name.slice(0, -3) : name);
    const written = await this.writeLocalMovie(copy, conflict.remoteText);
    if (!written.ok) {
      return written;
    }
    const uploadedCopy = await this.pushMovie(copy, conflict.remoteText, { kind: "add" });
    if (!uploadedCopy.ok) {
      return uploadedCopy;
    }
    const uploadedLocal = await this.pushMovie(name, conflict.localText, { kind: "overwrite" });
    if (!uploadedLocal.ok) {
      return uploadedLocal;
    }
    return ok(undefined);
  }

  private async replaceLocalFromRemote(): Promise<Result<void>> {
    const listed = await this.remote.list();
    if (!listed.ok) {
      return listed;
    }
    const documents: LibraryDocument[] = [];
    this.applyingRemote = true;
    try {
      for (const file of listed.value.files) {
        if (!movieRootName(file.name)) {
          continue;
        }
        const downloaded = await this.remote.download(file.name);
        if (!downloaded.ok) {
          return downloaded;
        }
        if (downloaded.value !== null) {
          documents.push({ name: file.name, text: downloaded.value.text });
        }
      }
      return this.local.replace(documents);
    } finally {
      this.applyingRemote = false;
    }
  }

  private async replaceRemoteFromLocal(): Promise<Result<void>> {
    const listed = await this.remote.list();
    if (!listed.ok) {
      return listed;
    }
    const local = await this.movieMap();
    if (!local.ok) {
      return local;
    }
    for (const file of listed.value.files) {
      if (movieRootName(file.name) && !local.value.has(file.name)) {
        const removed = await this.remote.remove(file.name, file.rev);
        if (!removed.ok) {
          return removed;
        }
      }
    }
    for (const [name, text] of local.value) {
      const uploaded = await this.pushMovie(name, text, { kind: "overwrite" });
      if (!uploaded.ok) {
        return uploaded;
      }
    }
    return ok(undefined);
  }

  private async writeLocalMovie(name: string, text: string | null): Promise<Result<void>> {
    const current = await this.local.readAll();
    if (!current.ok) {
      return current;
    }
    const next = current.value.filter((document) => document.name !== name);
    if (text !== null) {
      next.push({ name, text });
    }
    return this.local.replace(next);
  }

  private async movieMap(): Promise<Result<Map<string, string>>> {
    const documents = await this.local.readAll();
    if (!documents.ok) {
      return documents;
    }
    const movies = new Map<string, string>();
    for (const document of documents.value) {
      movies.set(document.name, document.text);
    }
    return ok(movies);
  }

  private async documentText(name: string): Promise<string | null> {
    const documents = await this.local.readAll();
    if (!documents.ok) {
      return null;
    }
    return documents.value.find((document) => document.name === name)?.text ?? null;
  }

  private async snapshot(): Promise<Result<{ movies: string; settings: string }>> {
    const movies = await this.local.readAll();
    if (!movies.ok) {
      return movies;
    }
    const settings = await this.localSettings();
    if (!settings.ok) {
      return settings;
    }
    return ok({
      movies: JSON.stringify(movies.value.map((document) => [document.name, document.text]).sort()),
      settings: JSON.stringify(settings.value),
    });
  }

  private async localSettings(): Promise<
    Result<{ kinopoisk: KinopoiskAccess | null; fanart: FanartAccess | null }>
  > {
    const kinopoisk = await this.local.readAccess();
    if (!kinopoisk.ok) {
      return kinopoisk;
    }
    const fanart = await this.local.readFanart();
    if (!fanart.ok) {
      return fanart;
    }
    return ok({ kinopoisk: kinopoisk.value, fanart: fanart.value });
  }

  private async saveLocalSettings(
    kinopoisk: KinopoiskAccess | null,
    fanart: FanartAccess | null,
  ): Promise<Result<void>> {
    const savedKey = await this.local.saveAccess(kinopoisk);
    if (!savedKey.ok) {
      return savedKey;
    }
    return this.local.saveFanart(fanart);
  }

  private async reportSince(before: { movies: string; settings: string }): Promise<Result<SyncReport>> {
    const after = await this.snapshot();
    if (!after.ok) {
      return after;
    }
    return ok({
      libraryChanged: after.value.movies !== before.movies,
      settingsChanged: after.value.settings !== before.settings,
    });
  }

  private async saveState(state: SyncState): Promise<Result<SyncState>> {
    const written = await this.store.write(state);
    if (!written.ok) {
      return written;
    }
    return ok(state);
  }

  private async accessToken(): Promise<Result<string>> {
    const state = await this.store.read();
    if (!state.ok) {
      return state;
    }
    const tokens = state.value.tokens;
    if (tokens === null) {
      return err({ kind: "dropbox_auth" });
    }
    if (tokens.expiresAt > Date.now() + 60_000) {
      return ok(tokens.accessToken);
    }
    const refreshed = await refreshDropboxToken(tokens.refreshToken);
    if (!refreshed.ok) {
      return refreshed;
    }
    state.value.tokens = refreshed.value;
    const written = await this.store.write(state.value);
    if (!written.ok) {
      return written;
    }
    return ok(refreshed.value.accessToken);
  }

  private async watchLoop(signal: AbortSignal, onChange: (report: SyncReport) => void): Promise<void> {
    while (!signal.aborted) {
      const state = await this.store.read();
      if (!state.ok || state.value.tokens === null || state.value.cursor === null || state.value.cursor === "") {
        await wait(2000, signal);
        continue;
      }
      const waited = await this.remote.longpoll(state.value.cursor, signal);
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
      const continued = await this.remote.continueList(state.value.cursor);
      if (!continued.ok) {
        await wait(5000, signal);
        continue;
      }
      const synced = await this.sync();
      if (!synced.ok) {
        this.notifyStatus();
        await wait(5000, signal);
        continue;
      }
      if (synced.value.libraryChanged || synced.value.settingsChanged) {
        onChange(synced.value);
      }
    }
  }

  private async duringWork<T>(work: () => Promise<Result<T>>): Promise<Result<T>> {
    this.work += 1;
    if (this.work === 1) {
      this.activity = "syncing";
      this.notifyStatus();
    }
    try {
      const result = await work();
      this.remember(result);
      return result;
    } finally {
      this.work -= 1;
      if (this.work === 0) {
        this.activity = "idle";
        this.notifyStatus();
      }
    }
  }

  private remember(result: Result<unknown>): void {
    if (result.ok) {
      return;
    }
    const kind = result.error.kind;
    this.problem = kind === "dropbox_auth" || kind === "dropbox_unavailable" ? kind : "io";
  }

  private notifyStatus(): void {
    for (const listener of this.statusListeners) {
      listener();
    }
  }
}

function pendingCount(state: SyncState): number {
  let pending = 0;
  for (const name of state.dirty) {
    if (state.conflicts[name] === undefined) {
      pending += 1;
    }
  }
  for (const name of Object.keys(state.removed)) {
    if (state.conflicts[name] === undefined) {
      pending += 1;
    }
  }
  return pending;
}

function linkOf(
  state: SyncState,
  activity: DropboxActivity,
  problem: DropboxProblem | null,
): DropboxLink {
  if (state.tokens === null) {
    return {
      link: "off",
      choicePending: false,
      conflicts: [],
      activity: "idle",
      pending: 0,
      lastSyncedAt: null,
      problem: null,
    };
  }
  return {
    link: "on",
    choicePending: state.choicePending,
    conflicts: Object.values(state.conflicts).map((conflict) => ({
      name: conflict.name,
      localText: conflict.localText,
      remoteText: conflict.remoteText,
    })),
    activity,
    pending: pendingCount(state),
    lastSyncedAt: state.lastSyncedAt,
    problem,
  };
}

async function sameMovieSets(
  local: Map<string, string>,
  remote: RemoteFile[],
  client: DropboxRemote,
): Promise<boolean> {
  if (local.size !== remote.length) {
    return false;
  }
  for (const file of remote) {
    const text = local.get(file.name);
    if (text === undefined) {
      return false;
    }
    if ((await contentHash(text)) !== file.contentHash) {
      const downloaded = await client.download(file.name);
      if (!downloaded.ok || downloaded.value === null || downloaded.value.text !== text) {
        return false;
      }
    }
  }
  return true;
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}
