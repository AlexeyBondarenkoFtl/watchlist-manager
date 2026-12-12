export type Rarity =
  | "common"
  | "uncommon"
  | "rare"
  | "holo_rare"
  | "ultra_rare"
  | "secret_rare";

export type Movie = {
  id: string;
  title: string;
  year: number | null;
  watched: boolean;
  tags: string[];
  rarity: Rarity;
  pattern: number;
};

export type MovieList = {
  movies: Movie[];
  warnings: string[];
  total: number;
  watched_count: number;
  catalog_tags: string[];
};

export type SortKey = "title" | "watched" | "year" | "tags" | "rarity";

export type MovieFilters = {
  watched?: boolean;
  tag?: string;
  rarity?: Rarity;
};

export type Source = {
  kind: string;
  path: string;
};

export type DirectoryListing = {
  path: string;
  parent: string | null;
  directories: string[];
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

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      headers: {
        accept: "application/json",
        ...(init?.body === undefined ? {} : { "content-type": "application/json" }),
        ...init?.headers,
      },
    });
  } catch {
    throw new ApiError("io");
  }
  const text = await response.text();
  let body: unknown = null;
  if (text !== "") {
    try {
      body = JSON.parse(text);
    } catch {
      throw new ApiError("io");
    }
  }
  if (!response.ok) {
    throw new ApiError(codeOf(body));
  }
  return body as T;
}

export const api = {
  getSource: () => call<Source | null>("/api/source"),
  setSource: (path: string) =>
    call<Source>("/api/source", { method: "PUT", body: JSON.stringify({ path }) }),
  listMovies: (key: SortKey, ascending: boolean, filters: MovieFilters = {}) => {
    const params = new URLSearchParams({
      key,
      ascending: String(ascending),
    });
    if (filters.watched !== undefined) {
      params.set("watched", String(filters.watched));
    }
    if (filters.tag) {
      params.set("tag", filters.tag);
    }
    if (filters.rarity) {
      params.set("rarity", filters.rarity);
    }
    return call<MovieList>(`/api/movies?${params}`);
  },
  addMovie: (movie: { title: string; year: number; watched: boolean; tags: string[] }) =>
    call<Movie>("/api/movies", { method: "POST", body: JSON.stringify(movie) }),
  setWatched: (id: string, watched: boolean) =>
    call<Movie>("/api/movies/watched", { method: "POST", body: JSON.stringify({ id, watched }) }),
  randomMovie: (yearFrom: number | null, yearTo: number | null) =>
    call<Movie | null>("/api/random", {
      method: "POST",
      body: JSON.stringify({ year_from: yearFrom, year_to: yearTo }),
    }),
  browse: (path: string | null) => {
    const suffix = path === null ? "" : `?path=${encodeURIComponent(path)}`;
    return call<DirectoryListing>(`/api/browse${suffix}`);
  },
};
