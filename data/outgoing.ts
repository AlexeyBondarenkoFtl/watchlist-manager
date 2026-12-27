import type { LibraryDocument } from "../domain/archive";
import { moviesFromDocuments } from "./incoming";
import { renderMovieList, type ListedMovie } from "./listFile";
import { renderMovieTable } from "./tableFile";

export type ExportKind = "list" | "folder" | "table";

export type ExportPayload = {
  kind: ExportKind;
  documents: LibraryDocument[];
  text: string;
  rows: string[][];
  skipped: string[];
};

export function writeOutgoing(kind: ExportKind, documents: LibraryDocument[]): ExportPayload {
  if (kind === "folder") {
    return {
      kind,
      documents: documents.filter((document) => document.name.endsWith(".md")),
      text: "",
      rows: [],
      skipped: documents.filter((document) => !document.name.endsWith(".md")).map((document) => document.name),
    };
  }
  const parsed = moviesFromDocuments(documents);
  if (kind === "list") {
    return { kind, documents: [], text: renderMovieList(parsed.movies), rows: [], skipped: parsed.skipped };
  }
  return {
    kind,
    documents: [],
    text: renderMovieTable(parsed.movies),
    rows: tableRows(parsed.movies),
    skipped: parsed.skipped,
  };
}

function tableRows(movies: ListedMovie[]): string[][] {
  const rows = [["title", "year", "watched", "tags", "posterUrl", "imdbId", "kinopoiskUrl", "alternativePosterUrl", "rarity"]];
  for (const movie of movies) {
    rows.push([
      movie.title,
      movie.year === null ? "" : String(movie.year),
      movie.watched ? "true" : "false",
      movie.tags.join(", "),
      movie.posterUrl ?? "",
      movie.imdbId ?? "",
      movie.kinopoiskUrl ?? "",
      movie.alternativePosterUrl ?? "",
      movie.rarity ?? "",
    ]);
  }
  return rows;
}
