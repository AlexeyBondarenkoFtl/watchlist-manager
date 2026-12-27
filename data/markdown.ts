import { isMap, parse, parseDocument, stringify } from "yaml";

import { err, ok, type Result } from "../domain/error";
import { MovieId, dropScore, imdbIdOf, kinopoiskUrlOf, replaceScore, type Movie, type MovieRevision } from "../domain/movie";
import { rarityFromCode, type Rarity, type StoredRarity } from "../domain/rarity";

type ParsedMovie = { ok: true; movie: Movie } | { ok: false; reason: string };

// Personal notes spell this key with a Latin "c" (U+0063). A Cyrillic "с" would miss the field.
const personalWatchedKey = "\u0063мотрел?";

export function parseMovie(fileName: string, text: string): ParsedMovie {
  const parts = splitDocument(text);
  if (parts === null) {
    return { ok: false, reason: "no frontmatter" };
  }
  let value: unknown;
  try {
    value = parse(parts.frontmatter);
  } catch (caught) {
    const reason = caught instanceof Error ? caught.message : "unreadable frontmatter";
    return { ok: false, reason };
  }
  if (!isRecord(value)) {
    return { ok: false, reason: "frontmatter is not a map" };
  }
  const title = titleField(value.title, fileName);
  if (!title.ok) {
    return title;
  }
  const year = yearField(Object.hasOwn(value, "year") ? value.year : value.год);
  if (!year.ok) {
    return year;
  }
  const watched = boolField(
    Object.hasOwn(value, "watched") ? value.watched : value[personalWatchedKey],
  );
  if (!watched.ok) {
    return watched;
  }
  const tags = tagsField(value.tags);
  if (!tags.ok) {
    return tags;
  }
  const rarity = rarityField(value.rarity);
  if (!rarity.ok) {
    return rarity;
  }
  return {
    ok: true,
    movie: {
      id: MovieId.new(fileName),
      title: title.title,
      year: year.year,
      posterUrl: typeof value.posterUrl === "string" ? value.posterUrl.trim() || undefined : undefined,
      imdbId: typeof value.imdbId === "string" ? imdbIdOf(value.imdbId) : undefined,
      kinopoiskUrl: typeof value.kinopoiskUrl === "string" ? kinopoiskUrlOf(value.kinopoiskUrl) : undefined,
      alternativePosterUrl:
        typeof value.alternativePosterUrl === "string" ? value.alternativePosterUrl.trim() || undefined : undefined,
      watched: watched.value ?? false,
      tags: tags.tags,
      rarity: rarity.rarity,
    },
  };
}

export function renderMovie(movie: Movie): string {
  const mapping: Record<string, unknown> = { title: movie.title };
  if (movie.year !== null) {
    mapping.year = movie.year;
  }
  if (movie.posterUrl) {
    mapping.posterUrl = movie.posterUrl;
  }
  if (movie.imdbId) {
    mapping.imdbId = movie.imdbId;
  }
  if (movie.kinopoiskUrl) {
    mapping.kinopoiskUrl = movie.kinopoiskUrl;
  }
  if (movie.alternativePosterUrl) {
    mapping.alternativePosterUrl = movie.alternativePosterUrl;
  }
  mapping.watched = movie.watched;
  mapping.tags = movie.tags;
  if (movie.rarity !== null) {
    mapping.rarity = movie.rarity;
  }
  return joinDocument(stringify(mapping), "");
}

export function withPoster(text: string, movie: Movie, url: string): Result<string | null> {
  const current = parseMovie(movie.id.asStr(), text);
  if (!current.ok) {
    return err({ kind: "io" });
  }
  if (current.movie.title !== movie.title || current.movie.year !== movie.year || current.movie.posterUrl) {
    return ok(null);
  }
  const parts = splitDocument(text);
  if (parts === null) {
    return err({ kind: "io" });
  }
  const document = parseDocument(parts.frontmatter);
  if (document.errors.length > 0 || !isMap(document.contents)) {
    return err({ kind: "io" });
  }
  document.set("posterUrl", url);
  return ok(joinDocument(document.toString(), parts.body));
}

export function withImdbId(text: string, movie: Movie, imdbId: string): Result<string | null> {
  const current = parseMovie(movie.id.asStr(), text);
  if (!current.ok) {
    return err({ kind: "io" });
  }
  if (current.movie.title !== movie.title || current.movie.year !== movie.year || current.movie.imdbId) {
    return ok(null);
  }
  const parts = splitDocument(text);
  if (parts === null) {
    return err({ kind: "io" });
  }
  const document = parseDocument(parts.frontmatter);
  if (document.errors.length > 0 || !isMap(document.contents)) {
    return err({ kind: "io" });
  }
  document.set("imdbId", imdbId);
  return ok(joinDocument(document.toString(), parts.body));
}

export function withKinopoiskUrl(text: string, movie: Movie, url: string): Result<string | null> {
  const current = parseMovie(movie.id.asStr(), text);
  if (!current.ok) {
    return err({ kind: "io" });
  }
  if (current.movie.title !== movie.title || current.movie.year !== movie.year || current.movie.kinopoiskUrl) {
    return ok(null);
  }
  const parts = splitDocument(text);
  if (parts === null) {
    return err({ kind: "io" });
  }
  const document = parseDocument(parts.frontmatter);
  if (document.errors.length > 0 || !isMap(document.contents)) {
    return err({ kind: "io" });
  }
  document.set("kinopoiskUrl", url);
  return ok(joinDocument(document.toString(), parts.body));
}

export function withAlternativePoster(text: string, movie: Movie, url: string): Result<string | null> {
  const current = parseMovie(movie.id.asStr(), text);
  if (!current.ok) {
    return err({ kind: "io" });
  }
  if (
    current.movie.title !== movie.title ||
    current.movie.year !== movie.year ||
    current.movie.alternativePosterUrl
  ) {
    return ok(null);
  }
  const parts = splitDocument(text);
  if (parts === null) {
    return err({ kind: "io" });
  }
  const document = parseDocument(parts.frontmatter);
  if (document.errors.length > 0 || !isMap(document.contents)) {
    return err({ kind: "io" });
  }
  document.set("alternativePosterUrl", url);
  return ok(joinDocument(document.toString(), parts.body));
}

export function withRating(text: string, score: number | null): Result<string> {
  const parts = splitDocument(text);
  if (parts === null) {
    return err({ kind: "movie_not_found" });
  }
  const document = parseDocument(parts.frontmatter);
  if (document.errors.length > 0 || !isMap(document.contents)) {
    return err({ kind: "io" });
  }
  const plain = document.toJS();
  const tags = tagsField(isRecord(plain) ? plain.tags : undefined);
  if (!tags.ok) {
    return err({ kind: "io" });
  }
  // replaceScore and dropScore are the domain rules. The edit stays on this
  // document so an unknown key and the text under the header are not rewritten away.
  document.set("tags", score === null ? dropScore(tags.tags) : replaceScore(tags.tags, score));
  return ok(joinDocument(document.toString(), parts.body));
}

export function withRarity(text: string, rarity: Rarity | null): Result<string> {
  const parts = splitDocument(text);
  if (parts === null) {
    return err({ kind: "movie_not_found" });
  }
  const document = parseDocument(parts.frontmatter);
  if (document.errors.length > 0 || !isMap(document.contents)) {
    return err({ kind: "io" });
  }
  // The edit stays on this document so an unknown key and the text under
  // the header are not rewritten away.
  if (rarity === null) {
    document.delete("rarity");
  } else {
    document.set("rarity", rarity);
  }
  return ok(joinDocument(document.toString(), parts.body));
}

export function withRevision(text: string, fileName: string, revision: MovieRevision): Result<string> {
  const parts = splitDocument(text);
  if (parts === null) {
    return err({ kind: "movie_not_found" });
  }
  const document = parseDocument(parts.frontmatter);
  if (document.errors.length > 0 || !isMap(document.contents)) {
    return err({ kind: "io" });
  }
  const current = parseMovie(fileName, text);
  if (!current.ok) {
    return err({ kind: "io" });
  }
  // A note with no title key keeps that shape until the title actually changes.
  // The file name stays the id either way.
  if (document.has("title") || revision.title !== current.movie.title) {
    document.set("title", revision.title);
  }
  // Keep the year key the file already uses (`year` or `год`). Clearing removes both
  // so a leftover alias does not become the year.
  if (revision.year === null) {
    document.delete("year");
    document.delete("год");
  } else if (document.has("год") && !document.has("year")) {
    document.set("год", revision.year);
  } else {
    document.set("year", revision.year);
  }
  if (document.has("tags") || revision.tags.length > 0) {
    document.set("tags", revision.tags);
  }
  return ok(joinDocument(document.toString(), parts.body));
}

export function withWatched(text: string, watched: boolean): Result<string> {
  const parts = splitDocument(text);
  if (parts === null) {
    return err({ kind: "movie_not_found" });
  }
  const document = parseDocument(parts.frontmatter);
  if (document.errors.length > 0 || !isMap(document.contents)) {
    return err({ kind: "io" });
  }
  // Only the watched flag changes, on the key the file already uses (`watched` or
  // `cмотрел?`). Unknown keys and the text under the header stay, so a later
  // field or a note is not discarded by a checkbox.
  document.set(document.has("watched") ? "watched" : personalWatchedKey, watched);
  return ok(joinDocument(document.toString(), parts.body));
}

/** Windows forbids `<>:"/\|?*` plus trailing dots and spaces. Other Unicode stays. */
export function allocateFileName(names: ReadonlySet<string>, title: string): string {
  const stem = sanitizeFileStem(title);
  const first = `${stem}.md`;
  if (!names.has(first)) {
    return first;
  }
  let suffix = 2;
  for (;;) {
    const candidate = `${stem}-${suffix}.md`;
    if (!names.has(candidate)) {
      return candidate;
    }
    suffix += 1;
  }
}

function sanitizeFileStem(title: string): string {
  let stem = "";
  for (const character of title) {
    const code = character.codePointAt(0);
    if (code === undefined) {
      continue;
    }
    if ("<>:\"/\\|?*".includes(character) || isControl(code)) {
      continue;
    }
    stem += character;
  }
  stem = stem.trim();
  while (stem.endsWith(".") || stem.endsWith(" ")) {
    stem = stem.slice(0, -1);
  }
  stem = stem.trim();
  if (stem.length === 0) {
    return "movie";
  }
  return stem;
}

function isControl(code: number): boolean {
  return code <= 0x1f || (code >= 0x7f && code <= 0x9f);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function titleField(
  value: unknown,
  fileName: string,
): { ok: true; title: string } | { ok: false; reason: string } {
  if (typeof value === "string" && value.trim() !== "") {
    return { ok: true, title: value };
  }
  // A personal note has no title key. The file name is the title; an empty stem still fails.
  const stem = fileName.endsWith(".md") ? fileName.slice(0, -3) : fileName;
  if (stem.trim() === "") {
    return { ok: false, reason: "missing title" };
  }
  return { ok: true, title: stem };
}

function yearField(
  value: unknown,
): { ok: true; year: number | null } | { ok: false; reason: string } {
  if (value === undefined || value === null) {
    return { ok: true, year: null };
  }
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 0xffff) {
    return { ok: false, reason: "year is not a number" };
  }
  return { ok: true, year: value };
}

function boolField(
  value: unknown,
): { ok: true; value: boolean | null } | { ok: false; reason: string } {
  if (value === undefined || value === null) {
    return { ok: true, value: null };
  }
  if (typeof value !== "boolean") {
    return { ok: false, reason: "watched is not a boolean" };
  }
  return { ok: true, value };
}

function rarityField(
  value: unknown,
): { ok: true; rarity: StoredRarity | null } | { ok: false; reason: string } {
  if (value === undefined || value === null) {
    return { ok: true, rarity: null };
  }
  if (typeof value !== "string") {
    return { ok: false, reason: "rarity is not text" };
  }
  if (value === "random") {
    return { ok: true, rarity: "random" };
  }
  const rarity = rarityFromCode(value);
  if (rarity === null) {
    // An unknown code is not a face. The key stays in the file until a rating writes it.
    return { ok: true, rarity: null };
  }
  return { ok: true, rarity };
}

function tagsField(value: unknown): { ok: true; tags: string[] } | { ok: false; reason: string } {
  if (value === undefined || value === null) {
    return { ok: true, tags: [] };
  }
  if (!Array.isArray(value)) {
    return { ok: false, reason: "tags are not a list" };
  }
  const tags: string[] = [];
  for (const tag of value) {
    if (typeof tag !== "string") {
      return { ok: false, reason: "tag is not text" };
    }
    tags.push(tag);
  }
  return { ok: true, tags };
}

function splitDocument(text: string): { frontmatter: string; body: string } | null {
  const source = text.startsWith("\uFEFF") ? text.slice(1) : text;
  let rest: string;
  if (source.startsWith("---\r\n")) {
    rest = source.slice(5);
  } else if (source.startsWith("---\n")) {
    rest = source.slice(4);
  } else {
    return null;
  }
  let lineStart = 0;
  for (let index = 0; index < rest.length; index += 1) {
    if (rest[index] !== "\n") {
      continue;
    }
    let end = index;
    if (end > 0 && rest[end - 1] === "\r") {
      end -= 1;
    }
    if (rest.slice(lineStart, end) === "---") {
      return { frontmatter: rest.slice(0, lineStart), body: rest.slice(index + 1) };
    }
    lineStart = index + 1;
  }
  if (rest.slice(lineStart) === "---") {
    return { frontmatter: rest.slice(0, lineStart), body: "" };
  }
  return null;
}

function joinDocument(yaml: string, body: string): string {
  let content = yaml.startsWith("---\n") ? yaml.slice(4) : yaml;
  if (!content.endsWith("\n")) {
    content += "\n";
  }
  return `---\n${content}---\n${body}`;
}
