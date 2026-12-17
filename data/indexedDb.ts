import { err, ok, type Result } from "../domain/error";
import type { LibraryArchive, LibraryDocument } from "../domain/archive";
import { MovieId, type Movie, type MovieRevision, type NewMovie } from "../domain/movie";
import type { StoredRarity } from "../domain/rarity";
import type { MovieList, MovieRepository } from "../domain/repository";
import {
  allocateFileName,
  parseMovie,
  renderMovie,
  withRating,
  withRevision,
  withWatched,
} from "./markdown";

const DATABASE = "watchlist";
const STORE = "documents";

export class IndexedDbMovieRepository implements MovieRepository, LibraryArchive {
  private opened: Promise<IDBDatabase> | null = null;
  private tail: Promise<void> = Promise.resolve();

  constructor(private readonly databaseName = DATABASE) {}

  list(): Promise<Result<MovieList>> {
    return this.enqueue(() => this.listNow());
  }

  add(movie: NewMovie): Promise<Result<Movie>> {
    return this.enqueue(() => this.addNow(movie));
  }

  setWatched(id: MovieId, watched: boolean): Promise<Result<Movie>> {
    return this.enqueue(() => this.setWatchedNow(id, watched));
  }

  revise(id: MovieId, revision: MovieRevision): Promise<Result<Movie>> {
    return this.enqueue(() => this.reviseNow(id, revision));
  }

  remove(id: MovieId): Promise<Result<void>> {
    return this.enqueue(() => this.removeNow(id));
  }

  setRating(id: MovieId, score: number, rarity: StoredRarity | null): Promise<Result<Movie>> {
    return this.enqueue(() => this.setRatingNow(id, score, rarity));
  }

  replace(documents: LibraryDocument[]): Promise<Result<void>> {
    return this.enqueue(() => this.replaceNow(documents));
  }

  readAll(): Promise<Result<LibraryDocument[]>> {
    return this.enqueue(() => this.readAllNow());
  }

  // One call at a time. Overlapping adds would read the same names and write one file twice.
  private enqueue<T>(work: () => Promise<T>): Promise<T> {
    const run = this.tail.then(work, work);
    this.tail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async listNow(): Promise<Result<MovieList>> {
    try {
      const documents = await this.readDocuments();
      const movies: Movie[] = [];
      const warnings: string[] = [];
      for (const document of documents) {
        if (!document.name.endsWith(".md")) {
          continue;
        }
        const parsed = parseMovie(document.name, document.text);
        if (parsed.ok) {
          movies.push(parsed.movie);
        } else {
          warnings.push(`${document.name}: ${parsed.reason}`);
        }
      }
      return ok({ movies, warnings });
    } catch (caught) {
      return ioResult(caught);
    }
  }

  private async addNow(movie: NewMovie): Promise<Result<Movie>> {
    try {
      const names = await this.names();
      const fileName = allocateFileName(names, movie.title);
      const saved: Movie = {
        id: MovieId.new(fileName),
        title: movie.title,
        year: movie.year,
        watched: movie.watched,
        tags: [...movie.tags],
        rarity: null,
      };
      await this.put(fileName, renderMovie(saved));
      return ok(saved);
    } catch (caught) {
      return ioResult(caught);
    }
  }

  private async setWatchedNow(id: MovieId, watched: boolean): Promise<Result<Movie>> {
    const name = id.asStr();
    if (!containedName(name)) {
      return err({ kind: "movie_not_found" });
    }
    try {
      const text = await this.get(name);
      if (text === null) {
        return err({ kind: "movie_not_found" });
      }
      const updated = withWatched(text, watched);
      if (!updated.ok) {
        return updated;
      }
      await this.put(name, updated.value);
      const parsed = parseMovie(name, updated.value);
      if (!parsed.ok) {
        return err({ kind: "io" });
      }
      return ok(parsed.movie);
    } catch (caught) {
      return ioResult(caught);
    }
  }

  private async reviseNow(id: MovieId, revision: MovieRevision): Promise<Result<Movie>> {
    const name = id.asStr();
    if (!containedName(name)) {
      return err({ kind: "movie_not_found" });
    }
    try {
      const text = await this.get(name);
      if (text === null) {
        return err({ kind: "movie_not_found" });
      }
      const updated = withRevision(text, name, revision);
      if (!updated.ok) {
        return updated;
      }
      await this.put(name, updated.value);
      const parsed = parseMovie(name, updated.value);
      if (!parsed.ok) {
        return err({ kind: "io" });
      }
      return ok(parsed.movie);
    } catch (caught) {
      return ioResult(caught);
    }
  }

  private async removeNow(id: MovieId): Promise<Result<void>> {
    const name = id.asStr();
    if (!containedName(name)) {
      return err({ kind: "movie_not_found" });
    }
    try {
      const text = await this.get(name);
      if (text === null) {
        return err({ kind: "movie_not_found" });
      }
      await this.drop(name);
      return ok(undefined);
    } catch (caught) {
      return ioResult(caught);
    }
  }

  private async setRatingNow(
    id: MovieId,
    score: number,
    rarity: StoredRarity | null,
  ): Promise<Result<Movie>> {
    const name = id.asStr();
    if (!containedName(name)) {
      return err({ kind: "movie_not_found" });
    }
    try {
      const text = await this.get(name);
      if (text === null) {
        return err({ kind: "movie_not_found" });
      }
      const updated = withRating(text, score, rarity);
      if (!updated.ok) {
        return updated;
      }
      await this.put(name, updated.value);
      const parsed = parseMovie(name, updated.value);
      if (!parsed.ok) {
        return err({ kind: "io" });
      }
      return ok(parsed.movie);
    } catch (caught) {
      return ioResult(caught);
    }
  }

  private async replaceNow(documents: LibraryDocument[]): Promise<Result<void>> {
    try {
      const db = await this.database();
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      store.clear();
      for (const document of documents) {
        store.put(document.text, document.name);
      }
      await transactionDone(tx);
      return ok(undefined);
    } catch (caught) {
      return ioResult(caught);
    }
  }

  private async readAllNow(): Promise<Result<LibraryDocument[]>> {
    try {
      return ok(await this.readDocuments());
    } catch (caught) {
      return ioResult(caught);
    }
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

  private async names(): Promise<Set<string>> {
    const db = await this.database();
    const tx = db.transaction(STORE, "readonly");
    const keys = await requestToPromise(tx.objectStore(STORE).getAllKeys());
    const names = new Set<string>();
    for (const key of keys) {
      if (typeof key === "string") {
        names.add(key);
      }
    }
    return names;
  }

  private async get(name: string): Promise<string | null> {
    const db = await this.database();
    const tx = db.transaction(STORE, "readonly");
    const value = await requestToPromise(tx.objectStore(STORE).get(name));
    if (typeof value !== "string") {
      return null;
    }
    return value;
  }

  private async put(name: string, text: string): Promise<void> {
    const db = await this.database();
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(text, name);
    await transactionDone(tx);
  }

  private async drop(name: string): Promise<void> {
    const db = await this.database();
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(name);
    await transactionDone(tx);
  }

  private async readDocuments(): Promise<LibraryDocument[]> {
    const db = await this.database();
    const tx = db.transaction(STORE, "readonly");
    const documents: LibraryDocument[] = [];
    await new Promise<void>((resolve, reject) => {
      const request = tx.objectStore(STORE).openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (cursor === null) {
          resolve();
          return;
        }
        if (typeof cursor.key === "string" && typeof cursor.value === "string") {
          documents.push({ name: cursor.key, text: cursor.value });
        }
        cursor.continue();
      };
      request.onerror = () => reject(request.error ?? new Error("indexeddb"));
    });
    return documents;
  }
}

/** The id is a file name. Reject anything that would leave the library folder. */
function containedName(name: string): boolean {
  return (
    name.length > 0 &&
    name !== "." &&
    name !== ".." &&
    !name.includes("/") &&
    !name.includes("\\") &&
    !name.includes("\0")
  );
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

// The browser message stays here. The page only receives the code `io`.
function ioResult<T>(_caught: unknown): Result<T> {
  return err({ kind: "io" });
}
