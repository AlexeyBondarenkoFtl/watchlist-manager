import {
  err,
  imdbIdOf,
  kinopoiskUrlOf,
  ok,
  type ImdbLookup,
  type KinopoiskUrlLookup,
  type MovieSearch,
  type MovieSuggestion,
  type Result,
} from "../domain/index";

export class Kinopoisk implements MovieSearch, ImdbLookup, KinopoiskUrlLookup {
  constructor(private readonly key: string, private readonly signal?: AbortSignal) {}

  async validate(): Promise<Result<void>> {
    const found = await this.search("кино", null);
    return found.ok ? ok(undefined) : found;
  }

  async search(title: string, year: number | null): Promise<Result<MovieSuggestion[]>> {
    const params = new URLSearchParams({ keyword: title, page: "1" });
    const response = await this.request(
      `https://kinopoiskapiunofficial.tech/api/v2.1/films/search-by-keyword?${params}`,
    );
    if (!response.ok) {
      return response;
    }
    const films = response.value.films;
    if (!Array.isArray(films)) {
      return err({ kind: "kinopoisk_unavailable" });
    }
    const movies: MovieSuggestion[] = [];
    for (const item of films) {
      if (!isRecord(item)) {
        continue;
      }
      const titleRu = typeof item.nameRu === "string" ? item.nameRu.trim() : "";
      const titleEn = typeof item.nameEn === "string" ? item.nameEn.trim() : "";
      const name = titleRu || titleEn;
      if (!name) {
        continue;
      }
      const released = yearOf(item.year);
      if (year !== null && released !== year) {
        continue;
      }
      const suggestion: MovieSuggestion = {
        title: name,
        originalTitle: titleEn || undefined,
        year: released,
        posterUrl: posterOf(item.posterUrl),
      };
      const imdbId = typeof item.imdbId === "string" ? imdbIdOf(item.imdbId) : undefined;
      if (imdbId) {
        suggestion.imdbId = imdbId;
      }
      const kinopoiskUrl = kinopoiskUrlFromId(item.filmId);
      if (kinopoiskUrl) {
        suggestion.kinopoiskUrl = kinopoiskUrl;
      }
      movies.push(suggestion);
    }
    return ok(movies);
  }

  async findImdbId(title: string, year: number | null): Promise<Result<string | null>> {
    const matched = await this.catalogMatch(title, year);
    if (!matched.ok) {
      return matched;
    }
    if (matched.value === null) {
      return ok(null);
    }
    const direct = typeof matched.value.imdbId === "string" ? imdbIdOf(matched.value.imdbId) : undefined;
    if (direct) {
      return ok(direct);
    }
    const filmId = filmIdOf(matched.value.kinopoiskId);
    if (filmId === null) {
      return ok(null);
    }
    return this.imdbFromFilm(filmId);
  }

  async findKinopoiskUrl(title: string, year: number | null): Promise<Result<string | null>> {
    const matched = await this.catalogMatch(title, year);
    if (!matched.ok) {
      return matched;
    }
    if (matched.value === null) {
      return ok(null);
    }
    return ok(kinopoiskUrlFromId(matched.value.kinopoiskId) ?? null);
  }

  private async catalogMatch(title: string, year: number | null): Promise<Result<Record<string, unknown> | null>> {
    const params = new URLSearchParams({ keyword: title, page: "1" });
    const response = await this.request(`https://kinopoiskapiunofficial.tech/api/v2.2/films?${params}`);
    if (!response.ok) {
      return response;
    }
    const items = response.value.items;
    if (!Array.isArray(items)) {
      return err({ kind: "kinopoisk_unavailable" });
    }
    const wanted = titleKey(title);
    for (const item of items) {
      if (!isRecord(item)) {
        continue;
      }
      const titleRu = typeof item.nameRu === "string" ? item.nameRu.trim() : "";
      const titleEn = typeof item.nameEn === "string" ? item.nameEn.trim() : "";
      const original = typeof item.nameOriginal === "string" ? item.nameOriginal.trim() : "";
      const name = titleRu || titleEn || original;
      if (!name) {
        continue;
      }
      const released = yearOf(item.year);
      if (year !== null && released !== year) {
        continue;
      }
      if (titleKey(name) !== wanted && titleKey(titleEn) !== wanted && titleKey(original) !== wanted) {
        continue;
      }
      return ok(item);
    }
    return ok(null);
  }

  private async imdbFromFilm(filmId: number): Promise<Result<string | null>> {
    const response = await this.request(`https://kinopoiskapiunofficial.tech/api/v2.2/films/${filmId}`);
    if (!response.ok) {
      return response;
    }
    const imdb = typeof response.value.imdbId === "string" ? imdbIdOf(response.value.imdbId) : undefined;
    return ok(imdb ?? null);
  }

  private async request(url: string): Promise<Result<Record<string, unknown>>> {
    const timeout = AbortSignal.timeout(10000);
    try {
      const response = await fetch(
        url,
        {
          headers: { "X-API-KEY": this.key, Accept: "application/json" },
          signal: this.signal ? AbortSignal.any([this.signal, timeout]) : timeout,
          referrerPolicy: "no-referrer",
          cache: "no-store",
        },
      );
      if (response.status === 401 || response.status === 403) {
        return err({ kind: "kinopoisk_key" });
      }
      if (response.status === 402) {
        return err({ kind: "kinopoisk_quota" });
      }
      if (response.status === 429) {
        return err({ kind: "kinopoisk_limit" });
      }
      if (!response.ok) {
        return err({ kind: "kinopoisk_unavailable" });
      }
      const body: unknown = await response.json();
      return isRecord(body) ? ok(body) : err({ kind: "kinopoisk_unavailable" });
    } catch (caught) {
      // A user cancel must stay distinct from a timeout or a dropped network.
      if (this.signal?.aborted) {
        throw caught;
      }
      return err({ kind: "kinopoisk_unavailable" });
    }
  }
}

function yearOf(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value)) {
    return value;
  }
  if (typeof value !== "string") {
    return null;
  }
  const matched = /^(\d{4})/.exec(value.trim());
  return matched ? Number(matched[1]) : null;
}

function posterOf(value: unknown): string | undefined {
  if (typeof value !== "string" || !/^https:\/\//i.test(value)) {
    return undefined;
  }
  const lower = value.toLowerCase();
  if (lower.includes("no-poster") || lower.includes("placeholder") || lower.includes("film_placeholder")) {
    return undefined;
  }
  return value;
}

function titleKey(title: string): string {
  return title.trim().toLowerCase().replaceAll("ё", "е").replace(/\s+/g, " ");
}

function filmIdOf(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : null;
}

function kinopoiskUrlFromId(value: unknown): string | undefined {
  const filmId = filmIdOf(value);
  return filmId === null ? undefined : kinopoiskUrlOf(`https://www.kinopoisk.ru/film/${filmId}/`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
