import "fake-indexeddb/auto";
import { parse } from "yaml";
import { expect, it } from "vitest";

import { AddMovie, ClearLibrary, ClearRating, DeleteMovie, MovieId, RateMovie, ReviseMovie, SetRarity, SetWatched, type Result } from "../domain/index";
import type { LibraryDocument } from "../domain/archive";
import { IndexedDbMovieRepository } from "./indexedDb";

const catalog: LibraryDocument[] = [
  doc(
    "Pizza Poltergeist, Grey Print.md",
    `---
title: Pizza Poltergeist, Grey Print
year: 2003
watched: false
tags:
- 4/10
- хоррор
- пицца
---
`,
  ),
  doc(
    "Аплодисменты из соседней квартиры.md",
    `---
title: Аплодисменты из соседней квартиры
year: 2008
watched: false
tags:
  - 10/10
  - драма
---
`,
  ),
  doc(
    "Белый.md",
    `---
title: Белый
year: 2000
watched: true
tags:
- 3/10
- Йоу
---
`,
  ),
  doc(
    "Жених и три неразрезанных торта.md",
    `---
title: Жених и три неразрезанных торта
year: 1998
watched: true
tags:
  - 2/10
  - комедия
  - торт
poster: handmade
---

Жених не двигается. Торты тоже.
`,
  ),
  doc(
    "Кетчуп, поднятый из-под земли.md",
    `---
title: Кетчуп, поднятый из-под земли
year: 1986
watched: true
tags:
  - 1/10
  - хоррор
---
`,
  ),
  doc(
    "Кукла с вешалки секонд-хенда.md",
    `---
title: Кукла с вешалки секонд-хенда
year: 2021
watched: false
tags:
  - 7/10
  - кукла
  - хоррор
---
`,
  ),
  doc(
    "Тёща молчит, пылесос работает.md",
    `---
title: Тёща молчит, пылесос работает
year: 2014
watched: false
tags:
  - 5/10
  - комедия
  - быт
---
`,
  ),
  doc(
    "Холодильник, который пережил всех.md",
    `---
title: Холодильник, который пережил всех
year: 1991
watched: false
tags:
  - 9/10
  - драма
---
`,
  ),
  doc(
    "Черновик немого крика.md",
    `---
title: Черновик немого крика
watched: false
tags:
  - 8/10
  - хоррор
---
`,
  ),
  doc(
    "Шашлык, поданный на поминках.md",
    `---
title: Шашлык, поданный на поминках
year: 2014
watched: false
tags:
- 6/10
- комедия
---
`,
  ),
  doc("битый.md", "Это не фильм. Шапки нет, разобрать нечего.\n"),
  doc("заметка.txt", "Это не фильм.\n"),
];

it("reads the festival catalog and skips what is not a movie", async () => {
  const repo = await libraryFromCatalog();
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
  expect(white.rarity).toBeNull();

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
  const repo = await libraryFromCatalog();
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

it("revises title, year, and tags without dropping an unknown key or the body", async () => {
  const repo = await libraryFromCatalog();
  const movie = unwrap(await repo.list()).movies.find(
    (item) => item.title === "Жених и три неразрезанных торта",
  );
  if (movie === undefined) {
    throw new Error("missing film");
  }

  const updated = unwrap(
    await new ReviseMovie(repo).execute(movie.id, {
      title: "Жених",
      year: 1999,
      tags: [" торт ", "2 / 10", "торт"],
    }),
  );
  expect(updated.id.asStr()).toBe(movie.id.asStr());
  expect(updated.title).toBe("Жених");
  expect(updated.year).toBe(1999);
  expect(updated.watched).toBe(true);
  expect(updated.tags).toEqual(["2/10", "торт"]);

  const stored = unwrap(await repo.readAll()).find((document) => document.name === movie.id.asStr());
  if (stored === undefined) {
    throw new Error("missing file");
  }
  expect(stored.text).toContain("Жених не двигается. Торты тоже.");
  const value = parse(stored.text.split("---")[1] ?? "");
  if (!isRecord(value)) {
    throw new Error("frontmatter");
  }
  expect(value.poster).toBe("handmade");
  expect(value.title).toBe("Жених");
  expect(value.year).toBe(1999);
  expect(value.watched).toBe(true);
  expect(value.tags).toEqual(["торт", "2/10"]);
});

it("keeps a personal note's keys and writes the year on the key the file uses", async () => {
  const watchedKey = "\u0063мотрел?";
  const name = "2001 год: Космическая одиссея.md";
  const repo = new IndexedDbMovieRepository(databaseName());
  unwrap(
    await repo.replace([
      {
        name,
        text: `---
год: 1968
${watchedKey}: true
tags:
- космос
награда: 🙈
---
Текст под шапкой.
`,
      },
    ]),
  );
  const movie = unwrap(await repo.list()).movies[0];
  if (movie === undefined) {
    throw new Error("missing film");
  }

  const tagged = unwrap(
    await new ReviseMovie(repo).execute(movie.id, {
      title: movie.title,
      year: 1968,
      tags: ["космос", "классика"],
    }),
  );
  expect(tagged.title).toBe("2001 год: Космическая одиссея");
  expect(tagged.tags).toEqual(["космос", "классика"]);

  const afterTags = unwrap(await repo.readAll())[0];
  if (afterTags === undefined) {
    throw new Error("missing file");
  }
  expect(afterTags.text).toContain("Текст под шапкой.");
  const taggedValue = parse(afterTags.text.split("---")[1] ?? "");
  if (!isRecord(taggedValue)) {
    throw new Error("frontmatter");
  }
  expect("title" in taggedValue).toBe(false);
  expect("year" in taggedValue).toBe(false);
  expect(taggedValue.год).toBe(1968);
  expect(taggedValue[watchedKey]).toBe(true);
  expect(taggedValue.награда).toBe("🙈");

  const renamed = unwrap(
    await new ReviseMovie(repo).execute(movie.id, {
      title: "Космическая одиссея",
      year: null,
      tags: ["классика"],
    }),
  );
  expect(renamed.title).toBe("Космическая одиссея");
  expect(renamed.year).toBeNull();
  expect(renamed.id.asStr()).toBe(name);

  const stored = unwrap(await repo.readAll())[0];
  if (stored === undefined) {
    throw new Error("missing file");
  }
  expect(stored.text).toContain("Текст под шапкой.");
  const value = parse(stored.text.split("---")[1] ?? "");
  if (!isRecord(value)) {
    throw new Error("frontmatter");
  }
  expect(value.title).toBe("Космическая одиссея");
  expect("год" in value).toBe(false);
  expect("year" in value).toBe(false);
  expect(value[watchedKey]).toBe(true);
  expect(value.награда).toBe("🙈");
  expect(value.tags).toEqual(["классика"]);
});

it("writes one score and a rarity without dropping an unknown key or the body", async () => {
  const repo = new IndexedDbMovieRepository(databaseName());
  const name = "Комедия.md";
  unwrap(
    await repo.replace([
      {
        name,
        text: `---
title: Комедия
year: 2001
watched: false
tags:
  - быт
  - 8 / 10
  - 2/10
poster: handmade
rarity: mythic
---
Заметка остаётся.
`,
      },
    ]),
  );
  const movie = unwrap(await repo.list()).movies[0];
  if (movie === undefined) {
    throw new Error("missing film");
  }
  expect(movie.rarity).toBeNull();

  const scored = unwrap(await new RateMovie(repo).execute(movie.id, 7));
  expect(scored.tags).toEqual(["7/10", "быт"]);
  expect(scored.rarity).toBeNull();

  const saved = unwrap(await new SetRarity(repo).execute(movie.id, "rare"));
  expect(saved.tags).toEqual(["7/10", "быт"]);
  expect(saved.rarity).toBe("rare");

  const stored = unwrap(await repo.readAll()).find((document) => document.name === name);
  if (stored === undefined) {
    throw new Error("missing file");
  }
  expect(stored.text).toContain("Заметка остаётся.");
  const frontmatter = stored.text.split("---")[1];
  const value = parse(frontmatter);
  if (!isRecord(value)) {
    throw new Error("frontmatter");
  }
  expect(value.poster).toBe("handmade");
  expect(value.rarity).toBe("rare");
  expect(value.tags).toEqual(["7/10", "быт"]);
  expect(value.year).toBe(2001);

  const cleared = unwrap(await new SetRarity(repo).execute(movie.id, null));
  expect(cleared.rarity).toBeNull();
  const again = unwrap(await repo.readAll()).find((document) => document.name === name);
  if (again === undefined) {
    throw new Error("missing file");
  }
  const clearedValue = parse(again.text.split("---")[1]);
  if (!isRecord(clearedValue)) {
    throw new Error("frontmatter");
  }
  expect("rarity" in clearedValue).toBe(false);
  expect(clearedValue.poster).toBe("handmade");
  expect(clearedValue.tags).toEqual(["7/10", "быт"]);
  expect(again.text).toContain("Заметка остаётся.");

  const unrated = unwrap(await new ClearRating(repo).execute(movie.id));
  expect(unrated.tags).toEqual(["быт"]);
  const unratedStored = unwrap(await repo.readAll()).find((document) => document.name === name);
  if (unratedStored === undefined) {
    throw new Error("missing file");
  }
  const unratedValue = parse(unratedStored.text.split("---")[1]);
  if (!isRecord(unratedValue)) {
    throw new Error("frontmatter");
  }
  expect(unratedValue.poster).toBe("handmade");
  expect(unratedValue.tags).toEqual(["быт"]);
  expect(unratedStored.text).toContain("Заметка остаётся.");
});

it("reads a random rarity as the stored mode", async () => {
  const repo = new IndexedDbMovieRepository(databaseName());
  unwrap(
    await repo.replace([
      {
        name: "Белый.md",
        text: `---
title: Белый
year: 2000
watched: true
tags:
  - 3/10
rarity: random
---
`,
      },
    ]),
  );
  const movie = unwrap(await repo.list()).movies[0];
  expect(movie?.rarity).toBe("random");
  expect(movie?.tags).toEqual(["3/10"]);
});

it("deletes one movie and leaves the other files", async () => {
  const repo = await libraryFromCatalog();
  const movie = unwrap(await repo.list()).movies.find(
    (item) => item.title === "Жених и три неразрезанных торта",
  );
  if (movie === undefined) {
    throw new Error("missing film");
  }
  const remove = new DeleteMovie(repo);

  expect(await remove.execute(movie.id)).toEqual({ ok: true, value: undefined });
  const names = unwrap(await repo.readAll()).map((document) => document.name);
  expect(names).not.toContain(movie.id.asStr());
  expect(names).toHaveLength(catalog.length - 1);
  const kept = unwrap(await repo.list()).movies.find((item) => item.title === "Белый");
  expect(kept?.year).toBe(2000);

  expect(await remove.execute(movie.id)).toEqual({
    ok: false,
    error: { kind: "movie_not_found" },
  });
  expect(await remove.execute(MovieId.new("../чужой.md"))).toEqual({
    ok: false,
    error: { kind: "movie_not_found" },
  });
  expect(unwrap(await repo.readAll())).toHaveLength(catalog.length - 1);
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

it("upgrades v1 documents and keeps Kinopoisk access out of library replacements and exports", async () => {
  const name = databaseName();
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("documents").put(catalog[0].text, catalog[0].name);
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      request.result.close();
      resolve();
    };
  });
  const repo = new IndexedDbMovieRepository(name);
  expect(unwrap(await repo.readAll())).toEqual([catalog[0]]);
  expect(unwrap(await repo.readAccess())).toBeNull();
  const access = { key: "test-only", valid: true };
  unwrap(await repo.saveAccess(access));
  unwrap(await repo.replace([catalog[1]]));
  expect(unwrap(await repo.readAll())).toEqual([catalog[1]]);
  expect(unwrap(await repo.readAccess())).toEqual(access);
  unwrap(await new ClearLibrary(repo).execute());
  expect(unwrap(await repo.readAll())).toEqual([]);
  expect(unwrap(await repo.readAccess())).toEqual(access);
  unwrap(await repo.saveAccess(null));
  unwrap(await repo.saveAccess({ ...access, valid: false }));
  expect(unwrap(await repo.readAccess())).toBeNull();
});

it("drops a leftover TMDB key and leaves the library untouched", async () => {
  const name = databaseName();
  const repo = new IndexedDbMovieRepository(name);
  unwrap(await repo.replace([catalog[0]]));
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.open(name);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("settings", "readwrite");
      tx.objectStore("settings").put({ key: "old-tmdb", valid: true }, "tmdb");
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => reject(tx.error);
    };
  });
  expect(unwrap(await repo.readAccess())).toBeNull();
  expect(unwrap(await repo.readAll())).toEqual([catalog[0]]);
});

it("keeps a poster through creation, edits, rating, watched and archive transfer", async () => {
  const repo = new IndexedDbMovieRepository(databaseName());
  const posterUrl = "https://kinopoiskapiunofficial.tech/images/posters/kp/example.jpg";
  const movie = unwrap(await new AddMovie(repo).execute({
    title: "Такси", year: 1998, watched: false, tags: ["тег"], posterUrl,
  }));
  expect(movie.posterUrl).toBe(posterUrl);
  unwrap(await repo.revise(movie.id, { title: "Такси!", year: 1998, tags: [] }));
  unwrap(await repo.setRating(movie.id, 9));
  unwrap(await repo.setRarity(movie.id, "rare"));
  unwrap(await repo.setWatched(movie.id, true));
  const copy = new IndexedDbMovieRepository(databaseName());
  unwrap(await copy.replace(unwrap(await repo.readAll())));
  expect(unwrap(await copy.list()).movies[0]).toMatchObject({
    posterUrl, title: "Такси!", rarity: "rare", watched: true, tags: ["9/10"],
  });
});

it("keeps an IMDb id and an alternative poster through creation and a later edit", async () => {
  const repo = new IndexedDbMovieRepository(databaseName());
  const movie = unwrap(await new AddMovie(repo).execute({
    title: "Такси",
    year: 1998,
    watched: false,
    tags: [],
    imdbId: "tt0118799",
    kinopoiskUrl: "https://www.kinopoisk.ru/film/342/",
    alternativePosterUrl: "https://example.org/alt.jpg",
  }));
  expect(movie.imdbId).toBe("tt0118799");
  expect(movie.kinopoiskUrl).toBe("https://www.kinopoisk.ru/film/342/");
  expect(movie.alternativePosterUrl).toBe("https://example.org/alt.jpg");
  unwrap(await repo.revise(movie.id, { title: "Такси!", year: 1998, tags: [] }));
  expect(unwrap(await repo.list()).movies[0]).toMatchObject({
    title: "Такси!",
    imdbId: "tt0118799",
    kinopoiskUrl: "https://www.kinopoisk.ru/film/342/",
    alternativePosterUrl: "https://example.org/alt.jpg",
  });
});

it("rechecks the latest document, preserving notes, unknown keys and concurrent edits", async () => {
  const repo = new IndexedDbMovieRepository(databaseName());
  unwrap(await repo.replace([catalog[3]]));
  const movie = unwrap(await repo.list()).movies[0];
  unwrap(await repo.revise(movie.id, { title: movie.title, year: 2001, tags: ["новый"] }));
  expect(unwrap(await repo.fillPoster(movie, "https://example.org/stale"))).toBe(false);
  const current = unwrap(await repo.list()).movies[0];
  unwrap(await repo.setWatched(movie.id, false));
  expect(unwrap(await repo.fillPoster(current, "https://example.org/first"))).toBe(true);
  expect(unwrap(await repo.fillPoster(current, "https://example.org/second"))).toBe(false);
  expect(unwrap(await repo.list()).movies[0]).toMatchObject({
    posterUrl: "https://example.org/first", watched: false, tags: ["новый"], year: 2001,
  });
  const document = unwrap(await repo.readAll())[0];
  expect(document.text).toContain("poster: handmade");
  expect(document.text).toContain("Жених не двигается. Торты тоже.");
});

it("fills an IMDb id and an alternative poster only while the document still matches", async () => {
  const repo = new IndexedDbMovieRepository(databaseName());
  const movie = unwrap(await new AddMovie(repo).execute({
    title: "Такси", year: 1998, watched: false, tags: [],
  }));
  expect(unwrap(await repo.fillImdbId(movie, "tt0118799"))).toBe(true);
  expect(unwrap(await repo.fillImdbId(movie, "tt0000001"))).toBe(false);
  const withId = unwrap(await repo.list()).movies[0];
  expect(unwrap(await repo.fillKinopoiskUrl(withId, "https://www.kinopoisk.ru/film/342/"))).toBe(true);
  expect(unwrap(await repo.fillKinopoiskUrl(withId, "https://www.kinopoisk.ru/film/1/"))).toBe(false);
  const withUrl = unwrap(await repo.list()).movies[0];
  expect(unwrap(await repo.fillAlternativePoster(withUrl, "https://example.org/alt.jpg"))).toBe(true);
  expect(unwrap(await repo.fillAlternativePoster(withUrl, "https://example.org/other.jpg"))).toBe(false);
  expect(unwrap(await repo.list()).movies[0]).toMatchObject({
    imdbId: "tt0118799",
    kinopoiskUrl: "https://www.kinopoisk.ru/film/342/",
    alternativePosterUrl: "https://example.org/alt.jpg",
  });
});

it("stores the Fanart key and the alternative-posters flag apart from the library", async () => {
  const repo = new IndexedDbMovieRepository(databaseName());
  expect(unwrap(await repo.readFanart())).toBeNull();
  unwrap(await repo.saveFanart({ key: "fanart-key", valid: true, alternativePosters: true }));
  expect(unwrap(await repo.readFanart())).toEqual({
    key: "fanart-key",
    valid: true,
    alternativePosters: true,
  });
  unwrap(await new ClearLibrary(repo).execute());
  expect(unwrap(await repo.readFanart())).toEqual({
    key: "fanart-key",
    valid: true,
    alternativePosters: true,
  });
});

function doc(name: string, text: string): LibraryDocument {
  return { name, text };
}

async function libraryFromCatalog(): Promise<IndexedDbMovieRepository> {
  const repo = new IndexedDbMovieRepository(databaseName());
  unwrap(await repo.replace(catalog));
  return repo;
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
