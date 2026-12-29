import { rarityFromCode, type StoredRarity } from "../domain/index";

export type ListedMovie = {
  title: string;
  year: number | null;
  watched: boolean;
  tags: string[];
  posterUrl?: string;
  imdbId?: string;
  kinopoiskUrl?: string;
  alternativePosterUrl?: string;
  rarity: StoredRarity | null;
};

export type ListRead = {
  movies: ListedMovie[];
  errors: string[];
};

const ITEM = /^(?:[-*+]\s+)(.+)$/u;
const YEAR_TAIL = /^(.*?)\s+\((\d{4})\)$/u;
const DETAIL = /^\s+([^:]+):\s*(.*)$/u;

export function parseMovieList(text: string): ListRead {
  const movies: ListedMovie[] = [];
  const errors: string[] = [];
  const lines = stripBom(text).split(/\r?\n/u);
  let current: ListedMovie | null = null;
  let lineNumber = 0;
  for (const raw of lines) {
    lineNumber += 1;
    const line = raw.replace(/\t/gu, "  ");
    if (line.trim() === "" || line.trimStart().startsWith("#")) {
      continue;
    }
    const item = ITEM.exec(line);
    if (item !== null) {
      if (current !== null) {
        movies.push(current);
      }
      const started = startMovie(item[1] ?? "");
      if (!started.ok) {
        errors.push(lineProblem(lineNumber, raw, started.reason));
        current = null;
        continue;
      }
      current = started.movie;
      continue;
    }
    const detail = DETAIL.exec(line);
    if (detail !== null && current !== null) {
      const applied = applyDetail(current, detail[1] ?? "", detail[2] ?? "");
      if (!applied.ok) {
        errors.push(lineProblem(lineNumber, raw, applied.reason));
      }
      continue;
    }
    errors.push(lineProblem(lineNumber, raw, "непонятная строка"));
  }
  if (current !== null) {
    movies.push(current);
  }
  return { movies, errors };
}

export function renderMovieList(movies: ListedMovie[]): string {
  const lines = ["# Фильмы", ""];
  for (const movie of movies) {
    const year = movie.year === null ? "" : ` (${movie.year})`;
    lines.push(`- ${movie.title}${year}`);
    lines.push(`  просмотрен: ${movie.watched ? "да" : "нет"}`);
    if (movie.tags.length > 0) {
      lines.push(`  теги: ${movie.tags.join(", ")}`);
    }
    if (movie.posterUrl) {
      lines.push(`  обложка: ${movie.posterUrl}`);
    }
    if (movie.imdbId) {
      lines.push(`  imdb: ${movie.imdbId}`);
    }
    if (movie.kinopoiskUrl) {
      lines.push(`  кинопоиск: ${movie.kinopoiskUrl}`);
    }
    if (movie.alternativePosterUrl) {
      lines.push(`  альтернативная обложка: ${movie.alternativePosterUrl}`);
    }
    if (movie.rarity !== null) {
      lines.push(`  редкость: ${movie.rarity}`);
    }
  }
  lines.push("");
  return lines.join("\n");
}

function startMovie(text: string): { ok: true; movie: ListedMovie } | { ok: false; reason: string } {
  const trimmed = text.trim();
  if (trimmed === "") {
    return { ok: false, reason: "пустое название" };
  }
  const headed = YEAR_TAIL.exec(trimmed);
  const title = (headed === null ? trimmed : headed[1] ?? "").trim();
  if (title === "") {
    return { ok: false, reason: "пустое название" };
  }
  const year = headed === null ? null : Number(headed[2]);
  return {
    ok: true,
    movie: { title, year, watched: false, tags: [], rarity: null },
  };
}

function applyDetail(
  movie: ListedMovie,
  key: string,
  value: string,
): { ok: true } | { ok: false; reason: string } {
  const name = key.trim().toLowerCase();
  const text = value.trim();
  if (name === "просмотрен" || name === "watched") {
    const watched = parseWatched(text);
    if (watched === null) {
      return { ok: false, reason: "просмотрен не распознан" };
    }
    movie.watched = watched;
    return { ok: true };
  }
  if (name === "теги" || name === "tags") {
    movie.tags = splitTags(text);
    return { ok: true };
  }
  if (name === "обложка" || name === "posterurl" || name === "poster") {
    movie.posterUrl = text === "" ? undefined : text;
    return { ok: true };
  }
  if (name === "imdb" || name === "imdbid") {
    movie.imdbId = text === "" ? undefined : text;
    return { ok: true };
  }
  if (name === "кинопоиск" || name === "kinopoiskurl") {
    movie.kinopoiskUrl = text === "" ? undefined : text;
    return { ok: true };
  }
  if (name === "альтернативная обложка" || name === "alternativeposterurl") {
    movie.alternativePosterUrl = text === "" ? undefined : text;
    return { ok: true };
  }
  if (name === "редкость" || name === "rarity") {
    if (text === "") {
      movie.rarity = null;
      return { ok: true };
    }
    if (text === "random") {
      movie.rarity = "random";
      return { ok: true };
    }
    const rarity = rarityFromCode(text);
    if (rarity === null) {
      return { ok: false, reason: "редкость не распознана" };
    }
    movie.rarity = rarity;
    return { ok: true };
  }
  if (name === "год" || name === "year") {
    if (text === "") {
      movie.year = null;
      return { ok: true };
    }
    if (!/^\d+$/u.test(text)) {
      return { ok: false, reason: "год не число" };
    }
    movie.year = Number(text);
    return { ok: true };
  }
  return { ok: false, reason: `неизвестное поле ${key.trim()}` };
}

export function parseWatched(value: string): boolean | null {
  const text = value.trim().toLowerCase();
  if (text === "") {
    return false;
  }
  if (text === "да" || text === "true" || text === "yes" || text === "1" || text === "✓") {
    return true;
  }
  if (text === "нет" || text === "false" || text === "no" || text === "0") {
    return false;
  }
  return null;
}

export function splitTags(value: string): string[] {
  if (value.trim() === "") {
    return [];
  }
  return value
    .split(",")
    .map((tag) => tag.trim())
    .filter((tag) => tag.length > 0);
}

export function lineProblem(lineNumber: number, line: string, reason: string): string {
  const shown = line.trim().replace(/\s+/gu, " ");
  if (shown === "") {
    return `строка ${lineNumber}: ${reason}`;
  }
  return `строка ${lineNumber}: ${shown} — ${reason}`;
}

export function stripBom(text: string): string {
  return text.startsWith("\uFEFF") ? text.slice(1) : text;
}
