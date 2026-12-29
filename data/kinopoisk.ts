import {
  err,
  imdbIdOf,
  kinopoiskUrlOf,
  ok,
  type ImdbLookup,
  type KinopoiskUrlLookup,
  type MovieData,
  type MovieDataLookup,
  type MovieSearch,
  type MovieSuggestion,
  type Result,
} from "../domain/index";

export class Kinopoisk implements MovieSearch, ImdbLookup, KinopoiskUrlLookup, MovieDataLookup {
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
      if (!yearsClose(year, released)) {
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

  async findMovieData(title: string, year: number | null, kinopoiskUrl?: string): Promise<Result<MovieData | null>> {
    const knownId = filmIdFromUrl(kinopoiskUrl);
    if (knownId !== null) {
      return this.dataFromFilm(knownId);
    }
    const matched = await this.catalogMatch(title, year);
    if (!matched.ok) {
      return matched;
    }
    if (matched.value === null) {
      return ok(null);
    }
    const data = movieDataOf(matched.value);
    if (data.imdbId) {
      return ok(data);
    }
    const filmId = filmIdOf(matched.value.kinopoiskId);
    if (filmId === null) {
      return ok(hasMovieData(data) ? data : null);
    }
    const card = await this.dataFromFilm(filmId);
    if (!card.ok) {
      return card;
    }
    if (card.value === null) {
      return ok(hasMovieData(data) ? data : null);
    }
    return ok({
      imdbId: card.value.imdbId ?? data.imdbId,
      posterUrl: data.posterUrl ?? card.value.posterUrl,
      kinopoiskUrl: data.kinopoiskUrl ?? card.value.kinopoiskUrl,
    });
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
    let best: Record<string, unknown> | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    let tied = false;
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
      if (!yearsClose(year, released) || !titlesMatch(title, titleRu, titleEn, original)) {
        continue;
      }
      const distance = yearDistance(year, released);
      const filmId = filmIdOf(item.kinopoiskId);
      if (best === null || distance < bestDistance) {
        best = item;
        bestDistance = distance;
        tied = false;
        continue;
      }
      if (distance === bestDistance && (filmId === null || filmId !== filmIdOf(best.kinopoiskId))) {
        tied = true;
      }
    }
    // Two equally close titles would make a guessed page worse than an empty field.
    return ok(tied ? null : best);
  }

  private async imdbFromFilm(filmId: number): Promise<Result<string | null>> {
    const found = await this.dataFromFilm(filmId);
    if (!found.ok) {
      return found;
    }
    return ok(found.value?.imdbId ?? null);
  }

  private async dataFromFilm(filmId: number): Promise<Result<MovieData | null>> {
    const response = await this.request(`https://kinopoiskapiunofficial.tech/api/v2.2/films/${filmId}`);
    if (!response.ok) {
      return response;
    }
    const data = movieDataOf(response.value);
    if (!data.kinopoiskUrl) {
      data.kinopoiskUrl = kinopoiskUrlFromId(filmId);
    }
    return ok(hasMovieData(data) ? data : null);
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
  if (typeof value !== "string") {
    return undefined;
  }
  // v2.2 examples still use http for this host. The page loads posters over https.
  const upgraded = value.replace(/^http:\/\/kinopoiskapiunofficial\.tech\//i, "https://kinopoiskapiunofficial.tech/");
  if (!/^https:\/\//i.test(upgraded)) {
    return undefined;
  }
  const lower = upgraded.toLowerCase();
  if (lower.includes("no-poster") || lower.includes("placeholder") || lower.includes("film_placeholder")) {
    return undefined;
  }
  return upgraded;
}

function yearsClose(wanted: number | null, released: number | null): boolean {
  if (wanted === null) {
    return true;
  }
  return released !== null && Math.abs(released - wanted) <= 1;
}

function yearDistance(wanted: number | null, released: number | null): number {
  if (wanted === null || released === null) {
    return 0;
  }
  return Math.abs(released - wanted);
}

function titlesMatch(wanted: string, ...candidates: string[]): boolean {
  return candidates.some((candidate) => candidate !== "" && titleKeysMatch(wanted, candidate));
}

function titleKeysMatch(left: string, right: string): boolean {
  const wanted = titleKey(left);
  const found = titleKey(right);
  if (wanted === "" || found === "") {
    return false;
  }
  if (wanted === found || compactTitle(wanted) === compactTitle(found)) {
    return true;
  }
  const wantedBare = stripArticle(wanted);
  const foundBare = stripArticle(found);
  return wantedBare === foundBare || compactTitle(wantedBare) === compactTitle(foundBare);
}

/** Fold case, ё, articles, and punctuation so "Человек-паук" and "The Matrix" still hit. */
function titleKey(title: string): string {
  return title
    .normalize("NFKC")
    .toLowerCase()
    .replaceAll("ё", "е")
    .replaceAll("&", " and ")
    .replace(/['’‘`´ʹʼ]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function compactTitle(title: string): string {
  return title.replaceAll(" ", "");
}

function stripArticle(title: string): string {
  return title.replace(/^(the|a|an) /, "");
}

function filmIdOf(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : null;
}

function kinopoiskUrlFromId(value: unknown): string | undefined {
  const filmId = filmIdOf(value);
  return filmId === null ? undefined : kinopoiskUrlOf(`https://www.kinopoisk.ru/film/${filmId}/`);
}

function filmIdFromUrl(value: string | undefined): number | null {
  if (!value) {
    return null;
  }
  const url = kinopoiskUrlOf(value);
  if (!url) {
    return null;
  }
  const matched = /^https:\/\/www\.kinopoisk\.ru\/film\/(\d+)\/$/.exec(url);
  return matched ? Number(matched[1]) : null;
}

function movieDataOf(item: Record<string, unknown>): MovieData {
  const data: MovieData = {};
  const imdbId = typeof item.imdbId === "string" ? imdbIdOf(item.imdbId) : undefined;
  if (imdbId) {
    data.imdbId = imdbId;
  }
  const posterUrl = posterOf(item.posterUrl);
  if (posterUrl) {
    data.posterUrl = posterUrl;
  }
  const kinopoiskUrl = kinopoiskUrlFromId(item.kinopoiskId);
  if (kinopoiskUrl) {
    data.kinopoiskUrl = kinopoiskUrl;
  }
  return data;
}

function hasMovieData(data: MovieData): boolean {
  return Boolean(data.imdbId || data.posterUrl || data.kinopoiskUrl);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
