import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";

export type Movie = {
  id: string;
  title: string;
  year: number | null;
  watched: boolean;
  tags: string[];
};

export type MovieList = {
  movies: Movie[];
  warnings: string[];
};

export type SortKey = "title" | "watched" | "year" | "tags";

export type Source = {
  kind: string;
  path: string;
};

export class ApiError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);
    this.name = "ApiError";
    this.code = code;
  }
}

function codeOf(error: unknown): string {
  if (typeof error === "string") {
    return error;
  }
  if (error && typeof error === "object" && "code" in error && typeof error.code === "string") {
    return error.code;
  }
  return "io";
}

async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(command, args);
  } catch (error) {
    throw new ApiError(codeOf(error));
  }
}

export const api = {
  getSource: () => call<Source | null>("get_source"),
  setSource: (path: string) => call<Source>("set_source", { path }),
  listMovies: (key: SortKey, ascending: boolean) =>
    call<MovieList>("list_movies", { sort: { key, ascending } }),
  addMovie: (movie: { title: string; year: number; watched: boolean; tags: string[] }) =>
    call<Movie>("add_movie", movie),
  setWatched: (id: string, watched: boolean) => call<Movie>("set_watched", { id, watched }),
  randomMovie: (yearFrom: number | null, yearTo: number | null) =>
    call<Movie | null>("random_movie", { year_from: yearFrom, year_to: yearTo }),
  pickFolder: async (): Promise<string | null> => {
    const selected = await open({
      directory: true,
      multiple: false,
      title: "Папка с фильмами",
    });
    return typeof selected === "string" ? selected : null;
  },
};
