import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import "fake-indexeddb/auto";
import { parse } from "yaml";
import { expect, it } from "vitest";

import { AddMovie, SetWatched, type Result } from "../domain/index";
import type { LibraryDocument } from "../domain/archive";
import { IndexedDbMovieRepository } from "./indexedDb";

const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), "../fixtures/library");

it("reads the festival catalog and skips what is not a movie", async () => {
  const repo = await libraryFromFixtures();
  const list = unwrap(await repo.list());
  const titles = list.movies.map((movie) => movie.title).sort();
  expect(titles).toEqual([
    "Pizza Poltergeist, Grey Print",
    "Аплодисменты из соседней квартиры",
    "Белый",
    "Жених и три неразрезанных торта",
    "Кетчуп, поднятый из-под земли",
    "Кукла с вешалки секонд-хенда",
    "Тёща молчит, пылесос работает",
    "Холодильник, который пережил всех",
    "Черновик немого крика",
    "Шашлык, поданный на поминках",
  ]);

  const white = list.movies.find((movie) => movie.title === "Белый");
  if (white === undefined) {
    throw new Error("missing film");
  }
  expect(white.year).toBe(2000);
  expect(white.watched).toBe(true);
  expect(white.tags).toEqual(["3/10", "Йоу"]);

  const draft = list.movies.find((movie) => movie.title === "Черновик немого крика");
  if (draft === undefined) {
    throw new Error("missing film");
  }
  expect(draft.year).toBeNull();
  expect(draft.watched).toBe(false);
  expect(draft.tags).toEqual(["8/10", "хоррор"]);
  expect(draft.id.asStr()).toBe("Черновик немого крика.md");

  const vacuum = list.movies.find((movie) => movie.title === "Тёща молчит, пылесос работает");
  if (vacuum === undefined) {
    throw new Error("missing film");
  }
  expect(vacuum.year).toBe(2014);
  expect(vacuum.tags).toEqual(["5/10", "комедия", "быт"]);

  expect(list.warnings.some((warning) => warning.includes("битый.md"))).toBe(true);
  expect(list.warnings.every((warning) => !warning.includes("заметка"))).toBe(true);
  expect(list.movies.every((movie) => !movie.id.asStr().endsWith(".txt"))).toBe(true);
});

it("toggling watched keeps unknown frontmatter and the body", async () => {
  const repo = await libraryFromFixtures();
  const movie = unwrap(await repo.list()).movies.find(
    (item) => item.title === "Жених и три неразрезанных торта",
  );
  if (movie === undefined) {
    throw new Error("missing film");
  }

  const updated = unwrap(await new SetWatched(repo).execute(movie.id, false));
  expect(updated.watched).toBe(false);

  const stored = unwrap(await repo.readAll()).find((document) => document.name === movie.id.asStr());
  if (stored === undefined) {
    throw new Error("missing file");
  }
  expect(stored.text).toContain("Жених не двигается. Торты тоже.");
  const frontmatter = stored.text.split("---")[1];
  const value = parse(frontmatter);
  if (!isRecord(value)) {
    throw new Error("frontmatter");
  }
  expect(value.poster).toBe("handmade");
  expect(value.watched).toBe(false);
  expect(value.year).toBe(1998);
});

it("reads a personal note and keeps its keys when watched changes", async () => {
  const watchedKey = "\u0063мотрел?";
  const named = "2001 год: Космическая одиссея.md";
  const namedText = `---
год: 1968
${watchedKey}: true
tags:
- космос
награда: 🙈
---
Текст под шапкой.
`;
  const emptyTags = `---
год: 2007
${watchedKey}: false
tags:
---
`;
  const repo = new IndexedDbMovieRepository(databaseName());
  unwrap(
    await repo.replace([
      { name: named, text: namedText },
      { name: "Афросамурай.md", text: emptyTags },
    ]),
  );

  const list = unwrap(await repo.list());
  expect(list.warnings).toEqual([]);

  const odyssey = list.movies.find((movie) => movie.id.asStr() === named);
  if (odyssey === undefined) {
    throw new Error("missing film");
  }
  expect(odyssey.title).toBe("2001 год: Космическая одиссея");
  expect(odyssey.year).toBe(1968);
  expect(odyssey.watched).toBe(true);
  expect(odyssey.tags).toEqual(["космос"]);

  const samurai = list.movies.find((movie) => movie.title === "Афросамурай");
  if (samurai === undefined) {
    throw new Error("missing film");
  }
  expect(samurai.year).toBe(2007);
  expect(samurai.watched).toBe(false);
  expect(samurai.tags).toEqual([]);

  const updated = unwrap(await new SetWatched(repo).execute(odyssey.id, false));
  expect(updated.watched).toBe(false);

  const stored = unwrap(await repo.readAll()).find((document) => document.name === named);
  if (stored === undefined) {
    throw new Error("missing file");
  }
  expect(stored.text).toContain("Текст под шапкой.");
  const frontmatter = stored.text.split("---")[1];
  const value = parse(frontmatter);
  if (!isRecord(value)) {
    throw new Error("frontmatter");
  }
  expect(value[watchedKey]).toBe(false);
  expect(value.год).toBe(1968);
  expect(value.награда).toBe("🙈");
  expect("watched" in value).toBe(false);
  expect("title" in value).toBe(false);
  expect("year" in value).toBe(false);
});

it("adds a sanitized file and avoids a name collision", async () => {
  const repo = new IndexedDbMovieRepository(databaseName());
  const add = new AddMovie(repo);
  const first = unwrap(
    await add.execute({
      title: "a/b: Тёща?",
      year: 2014,
      watched: false,
      tags: ["комедия"],
    }),
  );
  expect(first.id.asStr()).toBe("ab Тёща.md");

  const second = unwrap(
    await add.execute({
      title: "ab Тёща",
      year: 2015,
      watched: true,
      tags: [],
    }),
  );
  expect(second.id.asStr()).toBe("ab Тёща-2.md");

  const blank = unwrap(
    await add.execute({
      title: "???",
      year: 2000,
      watched: false,
      tags: [],
    }),
  );
  expect(blank.id.asStr()).toBe("movie.md");
  expect(unwrap(await repo.list()).movies).toHaveLength(3);
});

async function libraryFromFixtures(): Promise<IndexedDbMovieRepository> {
  const repo = new IndexedDbMovieRepository(databaseName());
  unwrap(await repo.replace(await loadFixtures()));
  return repo;
}

async function loadFixtures(): Promise<LibraryDocument[]> {
  const names = await readdir(fixtures);
  const documents: LibraryDocument[] = [];
  for (const name of names) {
    const text = await readFile(path.join(fixtures, name), "utf8");
    documents.push({ name, text });
  }
  return documents;
}

function databaseName(): string {
  return `watchlist-${crypto.randomUUID()}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function unwrap<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(result.error.kind);
  }
  return result.value;
}
