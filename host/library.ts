import { IndexedDbMovieRepository } from "../data/indexedDb";
import {
  AddMovie,
  DeleteMovie,
  ImportLibrary,
  ListMovies,
  PickRandomMovie,
  RateMovie,
  ReviseMovie,
  SetWatched,
  ok,
  type ImportReport,
  type IndexPicker,
  type LibraryDocument,
  type MovieRevision,
  type NewMovie,
  type RarityFilter,
  type Result,
  type SortKey,
  type StoredRarity,
} from "../domain/index";
import {
  errorCode,
  movieId,
  presentList,
  presentMovie,
  type MovieBody,
  type MovieListBody,
} from "./present";

export type Answer<T> = { ok: true; value: T } | { ok: false; code: string };

function coded<T>(result: Result<T>): Answer<T> {
  if (!result.ok) {
    return { ok: false, code: errorCode(result.error) };
  }
  return result;
}

class RandPicker implements IndexPicker {
  pick(len: number): number | null {
    if (len === 0) {
      return null;
    }
    return Math.floor(Math.random() * len);
  }
}

const repository = new IndexedDbMovieRepository();
const random = new RandPicker();

export type MovieFilters = {
  watched?: boolean;
  tag?: string;
  rarity?: RarityFilter;
  /** `false` keeps films with no score. A number keeps that score. */
  rated?: boolean | number;
  title?: string;
};

export async function listMovies(
  key: SortKey,
  ascending: boolean,
  filters: MovieFilters = {},
): Promise<Answer<MovieListBody>> {
  const listed = await new ListMovies(repository).execute({
    sort: { key, ascending },
    watched: filters.watched ?? null,
    tag: filters.tag ?? null,
    rarity: filters.rarity ?? null,
    rated: filters.rated ?? null,
    title: filters.title ?? null,
  });
  if (!listed.ok) {
    return coded(listed);
  }
  return coded(ok(presentList(listed.value)));
}

export async function addMovie(draft: NewMovie): Promise<Answer<MovieBody>> {
  const saved = await new AddMovie(repository).execute(draft);
  if (!saved.ok) {
    return coded(saved);
  }
  return coded(ok(presentMovie(saved.value)));
}

export async function deleteMovie(id: string): Promise<Answer<void>> {
  const removed = await new DeleteMovie(repository).execute(movieId(id));
  if (!removed.ok) {
    return coded(removed);
  }
  return coded(ok(undefined));
}

export async function reviseMovie(id: string, revision: MovieRevision): Promise<Answer<MovieBody>> {
  const updated = await new ReviseMovie(repository).execute(movieId(id), revision);
  if (!updated.ok) {
    return coded(updated);
  }
  return coded(ok(presentMovie(updated.value)));
}

export async function setWatched(id: string, watched: boolean): Promise<Answer<MovieBody>> {
  const updated = await new SetWatched(repository).execute(movieId(id), watched);
  if (!updated.ok) {
    return coded(updated);
  }
  return coded(ok(presentMovie(updated.value)));
}

export async function rateMovie(
  id: string,
  score: number,
  rarity: StoredRarity | null,
): Promise<Answer<MovieBody>> {
  const updated = await new RateMovie(repository).execute(movieId(id), score, rarity);
  if (!updated.ok) {
    return coded(updated);
  }
  return coded(ok(presentMovie(updated.value)));
}

export type RandomPick = {
  /** `null` keeps both watched and unwatched films. */
  watched: boolean | null;
  count: number;
  yearFrom: number | null;
  yearExact: number | null;
  yearTo: number | null;
  tag: string | null;
  /**
   * `null` keeps every film, `false` keeps films with no score,
   * `true` keeps any score, and a number keeps that score.
   */
  rated: boolean | number | null;
};

export async function randomMovie(pick: RandomPick): Promise<Answer<MovieBody[]>> {
  const picked = await new PickRandomMovie(repository, random).execute({
    watched: pick.watched,
    count: pick.count,
    yearFrom: pick.yearFrom,
    yearExact: pick.yearExact,
    yearTo: pick.yearTo,
    tag: pick.tag,
    rated: pick.rated,
  });
  if (!picked.ok) {
    return coded(picked);
  }
  return coded(ok(picked.value.map(presentMovie)));
}

export async function importLibrary(files: LibraryDocument[]): Promise<Answer<ImportReport>> {
  return coded(await new ImportLibrary(repository).execute(files));
}

export async function exportLibrary(): Promise<Answer<LibraryDocument[]>> {
  return coded(await repository.readAll());
}

export type { ImportReport, LibraryDocument, RarityFilter, SortKey, StoredRarity };
