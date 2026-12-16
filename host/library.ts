import { IndexedDbMovieRepository } from "../data/indexedDb";
import {
  AddMovie,
  ImportLibrary,
  ListMovies,
  PickRandomMovie,
  SetWatched,
  ok,
  type ImportReport,
  type IndexPicker,
  type LibraryDocument,
  type NewMovie,
  type Rarity,
  type Result,
  type SortKey,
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
  rarity?: Rarity;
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

export async function setWatched(id: string, watched: boolean): Promise<Answer<MovieBody>> {
  const updated = await new SetWatched(repository).execute(movieId(id), watched);
  if (!updated.ok) {
    return coded(updated);
  }
  return coded(ok(presentMovie(updated.value)));
}

export async function randomMovie(
  yearFrom: number | null,
  yearTo: number | null,
): Promise<Answer<MovieBody | null>> {
  const picked = await new PickRandomMovie(repository, random).execute({ yearFrom, yearTo });
  if (!picked.ok) {
    return coded(picked);
  }
  if (picked.value === null) {
    return coded(ok(null));
  }
  return coded(ok(presentMovie(picked.value)));
}

export async function importLibrary(files: LibraryDocument[]): Promise<Answer<ImportReport>> {
  return coded(await new ImportLibrary(repository).execute(files));
}

export async function exportLibrary(): Promise<Answer<LibraryDocument[]>> {
  return coded(await repository.readAll());
}

export type { ImportReport, LibraryDocument, Rarity, SortKey };
