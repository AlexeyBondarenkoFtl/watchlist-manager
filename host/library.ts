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
import { movieId, presentList, presentMovie, type MovieBody, type MovieListBody } from "./present";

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
};

export async function listMovies(
  key: SortKey,
  ascending: boolean,
  filters: MovieFilters = {},
): Promise<Result<MovieListBody>> {
  const listed = await new ListMovies(repository).execute({
    sort: { key, ascending },
    watched: filters.watched ?? null,
    tag: filters.tag ?? null,
    rarity: filters.rarity ?? null,
  });
  if (!listed.ok) {
    return listed;
  }
  return ok(presentList(listed.value));
}

export async function addMovie(draft: NewMovie): Promise<Result<MovieBody>> {
  const saved = await new AddMovie(repository).execute(draft);
  if (!saved.ok) {
    return saved;
  }
  return ok(presentMovie(saved.value));
}

export async function setWatched(id: string, watched: boolean): Promise<Result<MovieBody>> {
  const updated = await new SetWatched(repository).execute(movieId(id), watched);
  if (!updated.ok) {
    return updated;
  }
  return ok(presentMovie(updated.value));
}

export async function randomMovie(
  yearFrom: number | null,
  yearTo: number | null,
): Promise<Result<MovieBody | null>> {
  const picked = await new PickRandomMovie(repository, random).execute({ yearFrom, yearTo });
  if (!picked.ok) {
    return picked;
  }
  if (picked.value === null) {
    return ok(null);
  }
  return ok(presentMovie(picked.value));
}

export function importLibrary(files: LibraryDocument[]): Promise<Result<ImportReport>> {
  return new ImportLibrary(repository).execute(files);
}

export function exportLibrary(): Promise<Result<LibraryDocument[]>> {
  return repository.readAll();
}
