import {
  err,
  ok,
  type FanartAccess,
  type FanartSettings,
  type KinopoiskAccess,
  type KinopoiskSettings,
  type LibraryArchive,
  type LibraryDocument,
  type Movie,
  type MovieId,
  type MovieList,
  type MovieRepository,
  type MovieRevision,
  type NewMovie,
  type Rarity,
  type Result,
} from "../domain/index";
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
} from "./dropbox";
import { IndexedDbMovieRepository } from "./indexedDb";
import {
  forceLocalMovie,
  keepBothMovies,
  movieMap,
  reconcileMovies,
  replaceLocalFromRemote,
  replaceRemoteFromLocal,
  writeLocalMovie,
  type MovieSync,
} from "./syncMovies";
import {
  localSettings,
  reconcileSettings,
  resolveSettingsConflict,
} from "./syncSettings";
import {
  SyncStore,
  emptySyncState,
  type SyncState,
} from "./syncStore";
import { linkOf, sameMovieSets } from "./syncView";
import { flushLocal, watchLoop } from "./syncWatch";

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
  private watchStop: AbortController | null = null;
  private work = 0;
  private flushTimer: ReturnType<typeof setTimeout> | 0 = 0;
  // Rating and rarity often land together. One upload after a short pause covers both.
  private readonly flushWait = 400;
  private activity: DropboxActivity = "idle";
  private problem: DropboxProblem | null = null;
  private readonly statusListeners = new Set<() => void>();
  private readonly remote: DropboxRemote;
  private readonly movies: MovieSync;

  constructor(
    private readonly local = new IndexedDbMovieRepository(),
    private readonly store = new SyncStore(),
    remote?: DropboxRemote,
  ) {
    this.remote = remote ?? new DropboxClient(() => this.accessToken());
    this.movies = { local: this.local, remote: this.remote, applyingRemote: false };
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
    void watchLoop(stop.signal, onChange, this.store, this.remote, () => this.sync(), () => this.notifyStatus());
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
    const local = await movieMap(this.local);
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
        const pulled = await replaceLocalFromRemote(this.movies);
        if (!pulled.ok) {
          return pulled;
        }
      } else if (choice === "local") {
        const pushed = await replaceRemoteFromLocal(this.movies);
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
        const resolved = await resolveSettingsConflict(
          { local: this.local, remote: this.remote },
          state.value,
          conflict,
          choice,
        );
        if (!resolved.ok) {
          return resolved;
        }
      } else if (choice === "remote") {
        const applied = await writeLocalMovie(this.local, name, conflict.remoteText);
        if (!applied.ok) {
          return applied;
        }
        if (conflict.remoteRev !== null && conflict.remoteHash !== null) {
          state.value.files[name] = { rev: conflict.remoteRev, contentHash: conflict.remoteHash };
        } else {
          delete state.value.files[name];
        }
      } else if (choice === "local") {
        const pushed = await forceLocalMovie(this.remote, name, conflict);
        if (!pushed.ok) {
          return pushed;
        }
        Object.assign(state.value.files, pushed.value);
      } else {
        const kept = await keepBothMovies(this.movies, name, conflict);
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
    const movies = await reconcileMovies(this.movies, state.value, remoteMovies);
    if (!movies.ok) {
      return movies;
    }
    const settings = await reconcileSettings(
      { local: this.local, remote: this.remote },
      state.value,
      remoteSettings,
    );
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

  private flushLocal(): Promise<Result<void>> {
    return flushLocal({
      local: this.local,
      remote: this.remote,
      store: this.store,
      duringWork: (work) => this.duringWork(work),
      notifyStatus: () => this.notifyStatus(),
      markUnavailable: () => {
        this.problem = "dropbox_unavailable";
      },
    });
  }

  private async noteDirty(name: string): Promise<void> {
    if (this.movies.applyingRemote) {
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
    if (this.movies.applyingRemote) {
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
    const settings = await localSettings(this.local);
    if (!settings.ok) {
      return settings;
    }
    return ok({
      movies: JSON.stringify(movies.value.map((document) => [document.name, document.text]).sort()),
      settings: JSON.stringify(settings.value),
    });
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
