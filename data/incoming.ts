import type { LibraryDocument } from "../domain/archive";
import { MovieId, type Movie } from "../domain/movie";
import { parseMovieList, type ListedMovie } from "./listFile";
import { allocateFileName, parseMovie, renderMovie } from "./markdown";
import { parseMovieTable } from "./tableFile";

export type ImportKind = "list" | "folder" | "table";

export type IncomingFile = {
  name: string;
  text: string;
};

export type ImportPreview = {
  documents: LibraryDocument[];
  imported: number;
  failed: number;
  errors: string[];
};

export type ImportProgress = {
  done: number;
  total: number;
};

export function readIncoming(
  kind: ImportKind,
  files: IncomingFile[],
  pasted: string,
  progress?: (report: ImportProgress) => void,
): ImportPreview {
  if (kind === "folder") {
    return readFolder(files, progress);
  }
  if (kind === "list") {
    const listed = listSource(files, pasted);
    if (!listed.ok) {
      return report([], [listed.reason]);
    }
    return readListed(listed.text, progress);
  }
  const table = tableSource(files);
  if (!table.ok) {
    return report([], [table.reason]);
  }
  return readTable(table.text, progress);
}

export function moviesFromDocuments(documents: LibraryDocument[]): {
  movies: ListedMovie[];
  skipped: string[];
} {
  const movies: ListedMovie[] = [];
  const skipped: string[] = [];
  for (const document of documents) {
    if (!document.name.endsWith(".md")) {
      skipped.push(document.name);
      continue;
    }
    const parsed = parseMovie(document.name, document.text);
    if (!parsed.ok) {
      skipped.push(`${document.name}: ${parsed.reason}`);
      continue;
    }
    movies.push(fromMovie(parsed.movie));
  }
  return { movies, skipped };
}

function readFolder(
  files: IncomingFile[],
  progress?: (report: ImportProgress) => void,
): ImportPreview {
  const documents: LibraryDocument[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  const total = files.length;
  let done = 0;
  progress?.({ done, total });
  for (const file of files) {
    done += 1;
    if (!isMovieFileName(file.name)) {
      errors.push(`${file.name}: не Markdown`);
      progress?.({ done, total });
      continue;
    }
    if (seen.has(file.name)) {
      errors.push(`${file.name}: повтор имени`);
      progress?.({ done, total });
      continue;
    }
    seen.add(file.name);
    const parsed = parseMovie(file.name, file.text);
    if (!parsed.ok) {
      errors.push(`${file.name}: ${parsed.reason}`);
      progress?.({ done, total });
      continue;
    }
    documents.push({ name: file.name, text: file.text });
    progress?.({ done, total });
  }
  return report(documents, errors);
}

function readListed(text: string, progress?: (report: ImportProgress) => void): ImportPreview {
  if (text.trim() === "") {
    return report([], ["нет текста списка"]);
  }
  const parsed = parseMovieList(text);
  return documentsFromMovies(parsed.movies, parsed.errors, progress);
}

function readTable(text: string, progress?: (report: ImportProgress) => void): ImportPreview {
  if (text.trim() === "") {
    return report([], ["нет таблицы"]);
  }
  const parsed = parseMovieTable(text);
  return documentsFromMovies(parsed.movies, parsed.errors, progress);
}

function documentsFromMovies(
  movies: ListedMovie[],
  errors: string[],
  progress?: (report: ImportProgress) => void,
): ImportPreview {
  const documents: LibraryDocument[] = [];
  const names = new Set<string>();
  const total = movies.length;
  let done = 0;
  progress?.({ done, total });
  for (const movie of movies) {
    done += 1;
    const name = allocateFileName(names, movie.title);
    names.add(name);
    documents.push({ name, text: renderMovie(toMovie(name, movie)) });
    progress?.({ done, total });
  }
  return report(documents, errors);
}

function listSource(
  files: IncomingFile[],
  pasted: string,
): { ok: true; text: string } | { ok: false; reason: string } {
  if (pasted.trim() !== "") {
    return { ok: true, text: pasted };
  }
  const markdown = files.filter((file) => file.name.toLowerCase().endsWith(".md"));
  if (markdown.length === 1) {
    return { ok: true, text: markdown[0]?.text ?? "" };
  }
  if (markdown.length > 1) {
    return { ok: false, reason: "нужен один md файл" };
  }
  if (files.length === 1) {
    return { ok: true, text: files[0]?.text ?? "" };
  }
  return { ok: false, reason: "нет текста списка" };
}

function tableSource(files: IncomingFile[]): { ok: true; text: string } | { ok: false; reason: string } {
  const tables = files.filter((file) => {
    const name = file.name.toLowerCase();
    return name.endsWith(".csv") || name.endsWith(".txt");
  });
  if (tables.length === 1) {
    return { ok: true, text: tables[0]?.text ?? "" };
  }
  if (tables.length > 1) {
    return { ok: false, reason: "нужна одна таблица" };
  }
  if (files.length === 1) {
    return { ok: true, text: files[0]?.text ?? "" };
  }
  return { ok: false, reason: "нет таблицы" };
}

function report(documents: LibraryDocument[], errors: string[]): ImportPreview {
  return {
    documents,
    imported: documents.length,
    failed: errors.length,
    errors,
  };
}

function toMovie(name: string, movie: ListedMovie): Movie {
  return {
    id: MovieId.new(name),
    title: movie.title,
    year: movie.year,
    posterUrl: movie.posterUrl,
    imdbId: movie.imdbId,
    kinopoiskUrl: movie.kinopoiskUrl,
    alternativePosterUrl: movie.alternativePosterUrl,
    watched: movie.watched,
    tags: movie.tags,
    rarity: movie.rarity,
  };
}

function fromMovie(movie: Movie): ListedMovie {
  return {
    title: movie.title,
    year: movie.year,
    posterUrl: movie.posterUrl,
    imdbId: movie.imdbId,
    kinopoiskUrl: movie.kinopoiskUrl,
    alternativePosterUrl: movie.alternativePosterUrl,
    watched: movie.watched,
    tags: movie.tags,
    rarity: movie.rarity,
  };
}

function isMovieFileName(name: string): boolean {
  if (
    name.length === 0 ||
    name === "." ||
    name === ".." ||
    name.includes("/") ||
    name.includes("\\") ||
    name.includes("\0")
  ) {
    return false;
  }
  return name.endsWith(".md");
}
