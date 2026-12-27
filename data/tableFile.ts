import { rarityFromCode } from "../domain/rarity";
import { lineProblem, parseWatched, splitTags, type ListedMovie } from "./listFile";

export type TableRead = {
  movies: ListedMovie[];
  errors: string[];
};

const HEADERS: Record<string, keyof ListedMovie | "poster"> = {
  title: "title",
  название: "title",
  year: "year",
  год: "year",
  watched: "watched",
  просмотрен: "watched",
  tags: "tags",
  теги: "tags",
  posterurl: "poster",
  poster: "poster",
  обложка: "poster",
  imdbid: "imdbId",
  imdb: "imdbId",
  kinopoiskurl: "kinopoiskUrl",
  кинопоиск: "kinopoiskUrl",
  alternativeposterurl: "alternativePosterUrl",
  rarity: "rarity",
  редкость: "rarity",
};

export function parseMovieTable(text: string): TableRead {
  const movies: ListedMovie[] = [];
  const errors: string[] = [];
  const rows = parseCsv(stripBom(text));
  if (rows.length === 0) {
    return { movies, errors: ["таблица пуста"] };
  }
  const header = rows[0] ?? [];
  const columns = header.map((cell) => HEADERS[cell.trim().toLowerCase()] ?? null);
  if (!columns.includes("title")) {
    return { movies, errors: ["нет столбца title"] };
  }
  for (let index = 1; index < rows.length; index += 1) {
    const row = rows[index] ?? [];
    if (row.every((cell) => cell.trim() === "")) {
      continue;
    }
    const parsed = readRow(columns, row, index + 1);
    if (!parsed.ok) {
      errors.push(parsed.reason);
      continue;
    }
    movies.push(parsed.movie);
  }
  return { movies, errors };
}

export function renderMovieTable(movies: ListedMovie[]): string {
  const lines = ["title,year,watched,tags,posterUrl,imdbId,kinopoiskUrl,alternativePosterUrl,rarity"];
  for (const movie of movies) {
    lines.push(
      [
        csvCell(movie.title),
        movie.year === null ? "" : String(movie.year),
        movie.watched ? "true" : "false",
        csvCell(movie.tags.join(", ")),
        csvCell(movie.posterUrl ?? ""),
        csvCell(movie.imdbId ?? ""),
        csvCell(movie.kinopoiskUrl ?? ""),
        csvCell(movie.alternativePosterUrl ?? ""),
        movie.rarity ?? "",
      ].join(","),
    );
  }
  return `${lines.join("\n")}\n`;
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const source = text.replace(/\r\n/gu, "\n").replace(/\r/gu, "\n");
  const delimiter = detectDelimiter(source);
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index] ?? "";
    if (quoted) {
      if (character === '"') {
        if (source[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += character;
      }
      continue;
    }
    if (character === '"') {
      quoted = true;
      continue;
    }
    if (character === delimiter) {
      row.push(cell);
      cell = "";
      continue;
    }
    if (character === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      continue;
    }
    cell += character;
  }
  if (quoted || cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function readRow(
  columns: Array<keyof ListedMovie | "poster" | null>,
  row: string[],
  line: number,
): { ok: true; movie: ListedMovie } | { ok: false; reason: string } {
  const movie: ListedMovie = {
    title: "",
    year: null,
    watched: false,
    tags: [],
    rarity: null,
  };
  for (let index = 0; index < columns.length; index += 1) {
    const column = columns[index];
    if (column === null || column === undefined) {
      continue;
    }
    const value = (row[index] ?? "").trim();
    if (column === "title") {
      movie.title = value;
      continue;
    }
    if (column === "year") {
      if (value === "") {
        movie.year = null;
        continue;
      }
      if (!/^\d+$/u.test(value)) {
        return { ok: false, reason: lineProblem(line, row.join(", "), "год не число") };
      }
      movie.year = Number(value);
      continue;
    }
    if (column === "watched") {
      const watched = parseWatched(value);
      if (watched === null) {
        return { ok: false, reason: lineProblem(line, row.join(", "), "просмотрен не распознан") };
      }
      movie.watched = watched;
      continue;
    }
    if (column === "tags") {
      movie.tags = splitTags(value);
      continue;
    }
    if (column === "poster") {
      movie.posterUrl = value === "" ? undefined : value;
      continue;
    }
    if (column === "imdbId") {
      movie.imdbId = value === "" ? undefined : value;
      continue;
    }
    if (column === "kinopoiskUrl") {
      movie.kinopoiskUrl = value === "" ? undefined : value;
      continue;
    }
    if (column === "alternativePosterUrl") {
      movie.alternativePosterUrl = value === "" ? undefined : value;
      continue;
    }
    if (value === "") {
      movie.rarity = null;
      continue;
    }
    if (value === "random") {
      movie.rarity = "random";
      continue;
    }
    const rarity = rarityFromCode(value);
    if (rarity === null) {
      return { ok: false, reason: lineProblem(line, row.join(", "), "редкость не распознана") };
    }
    movie.rarity = rarity;
  }
  if (movie.title === "") {
    return { ok: false, reason: lineProblem(line, row.join(", "), "пустое название") };
  }
  return { ok: true, movie };
}

function detectDelimiter(text: string): string {
  const first = text.split("\n", 1)[0] ?? "";
  let commas = 0;
  let semis = 0;
  let quoted = false;
  for (const character of first) {
    if (character === '"') {
      quoted = !quoted;
      continue;
    }
    if (quoted) {
      continue;
    }
    if (character === ",") {
      commas += 1;
    }
    if (character === ";") {
      semis += 1;
    }
  }
  return semis > commas ? ";" : ",";
}

function csvCell(value: string): string {
  if (/[",\n;]/u.test(value)) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}

function stripBom(text: string): string {
  return text.startsWith("\uFEFF") ? text.slice(1) : text;
}
