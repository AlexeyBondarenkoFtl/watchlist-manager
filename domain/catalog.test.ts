import { expect, it } from "vitest";

import {
  AddMovie,
  DeleteMovie,
  FillMissingAlternativePosters,
  FillMissingImdbIds,
  FillMissingKinopoiskUrls,
  FillMissingMovieData,
  FillMissingPosters,
  cardFace,
  ClearLibrary,
  ClearRating,
  ImportLibrary,
  ListMovies,
  MovieId,
  PickRandomMovie,
  RateMovie,
  dropScore,
  replaceScore,
  ReviseMovie,
  SetRarity,
  SetWatched,
  err,
  ok,
  type CatalogQuery,
  type IndexPicker,
  type LibraryArchive,
  type LibraryDocument,
  type Movie,
  type MovieCatalog,
  type MovieRevision,
  type MovieList,
  type MovieRepository,
  type NewMovie,
  type PosterProgress,
  type RandomQuery,
  type Rarity,
  type RarityFilter,
  type Result,
  type Sort,
} from "./index";

it("fills only matching missing posters in result order, including notes without a year", async () => {
  const repo = new MemoryRepo([
    film("Такси", 1998, false, []),
    film("Alien", null, true, []),
    film("Пропуск", 2001, true, []),
    film("Ошибка", 2020, false, []),
    { ...film("Готово", 2022, false, []), posterUrl: "https://example.org/keep" },
  ]);
  const fill = new FillMissingPosters(repo, {
    async search(title, year) {
      if (title === "Ошибка") {
        return err({ kind: "kinopoisk_unavailable" });
      }
      if (year === null) {
        return ok([{ title: "Чужой", originalTitle: "Alien", year: 1979, posterUrl: "https://example.org/alien" }]);
      }
      return ok([
        { title: "Такси", year: year + 1, posterUrl: "https://example.org/wrong" },
        { title: "Такси 2", year, posterUrl: "https://example.org/sequel" },
        { title: "Такси", year },
        { title: "ТАКСИ", year, posterUrl: "https://example.org/first" },
        { title: "Такси", year, posterUrl: "https://example.org/last" },
      ]);
    },
  });
  const steps: PosterProgress[] = [];
  const report = unwrap(await fill.execute((step) => steps.push(step)));
  expect(steps.map((step) => step.added + step.skipped + step.failed)).toEqual([0, 1, 2, 3, 4]);
  expect(report).toEqual({ total: 4, added: 2, skipped: 1, failed: 1 });
  expect(unwrap(await repo.list()).movies.map((movie) => movie.posterUrl)).toEqual([
    "https://example.org/first", "https://example.org/alien", undefined, undefined, "https://example.org/keep",
  ]);
  expect(unwrap(await fill.execute(() => {}))).toEqual({ total: 2, added: 0, skipped: 1, failed: 1 });
});

it("fills missing Kinopoisk URLs and skips a film the catalog does not identify", async () => {
  const repo = new MemoryRepo([
    film("Такси", 1998, false, []),
    { ...film("Готово", 2022, false, []), kinopoiskUrl: "https://www.kinopoisk.ru/film/1/" },
    film("Пропуск", 2001, true, []),
  ]);
  const fill = new FillMissingKinopoiskUrls(repo, {
    async findKinopoiskUrl(title) {
      return ok(title === "Такси" ? "https://www.kinopoisk.ru/film/342/" : null);
    },
  });
  expect(unwrap(await fill.execute(() => {}))).toEqual({ total: 2, added: 1, skipped: 1, failed: 0 });
  expect(unwrap(await repo.list()).movies.map((movie) => movie.kinopoiskUrl)).toEqual([
    "https://www.kinopoisk.ru/film/342/",
    "https://www.kinopoisk.ru/film/1/",
    undefined,
  ]);
});

it("fills missing IMDb ids and skips a film the catalog does not identify", async () => {
  const repo = new MemoryRepo([
    film("Такси", 1998, false, []),
    { ...film("Готово", 2022, false, []), imdbId: "tt0110912" },
    film("Пропуск", 2001, true, []),
  ]);
  const fill = new FillMissingImdbIds(repo, {
    async findImdbId(title) {
      return ok(title === "Такси" ? "tt0118799" : null);
    },
  });
  expect(unwrap(await fill.execute(() => {}))).toEqual({ total: 2, added: 1, skipped: 1, failed: 0 });
  expect(unwrap(await repo.list()).movies.map((movie) => movie.imdbId)).toEqual([
    "tt0118799",
    "tt0110912",
    undefined,
  ]);
});

it("fills alternative posters only for films that already have an IMDb id", async () => {
  const repo = new MemoryRepo([
    { ...film("Такси", 1998, false, []), imdbId: "tt0118799" },
    film("Без id", 2001, true, []),
    { ...film("Готово", 2022, false, []), imdbId: "tt0110912", alternativePosterUrl: "https://example.org/keep" },
  ]);
  const fill = new FillMissingAlternativePosters(repo, {
    async posterFor(imdbId) {
      return ok(imdbId === "tt0118799" ? "https://example.org/alt" : null);
    },
  });
  expect(unwrap(await fill.execute(() => {}))).toEqual({ total: 1, added: 1, skipped: 0, failed: 0 });
  expect(unwrap(await repo.list()).movies.map((movie) => movie.alternativePosterUrl)).toEqual([
    "https://example.org/alt",
    undefined,
    "https://example.org/keep",
  ]);
});

it("stops on rejected credentials without rolling back a completed poster", async () => {
  const repo = new MemoryRepo([film("А", 2000, false, []), film("Б", 2000, true, [])]);
  const fill = new FillMissingPosters(repo, {
    async search(title, year) {
      return title === "А" ? ok([{ title, year, posterUrl: "https://example.org/a" }]) : err({ kind: "kinopoisk_key" });
    },
  });
  expect(await fill.execute(() => {})).toEqual(err({ kind: "kinopoisk_key" }));
  expect(unwrap(await repo.list()).movies[0].posterUrl).toBe("https://example.org/a");
});

it("keeps filling later posters after one document cannot be written", async () => {
  const repo = new MemoryRepo([film("Сбой", 2000, false, []), film("Такси", 1998, true, [])]);
  repo.failFillTitle = "Сбой";
  const fill = new FillMissingPosters(repo, {
    async search(title, year) {
      return ok([{ title, year, posterUrl: `https://example.org/${title}` }]);
    },
  });
  expect(unwrap(await fill.execute(() => {}))).toEqual({ total: 2, added: 1, skipped: 0, failed: 1 });
  expect(unwrap(await repo.list()).movies.map((movie) => movie.posterUrl)).toEqual([
    undefined,
    "https://example.org/Такси",
  ]);
});

it("stops a poster fill on cancel without treating the abort as a catalog miss", async () => {
  const repo = new MemoryRepo([film("А", 2000, false, []), film("Б", 2000, true, [])]);
  const controller = new AbortController();
  const fill = new FillMissingPosters(repo, {
    async search(title, year) {
      if (title === "Б") {
        controller.abort();
        throw new DOMException("Aborted", "AbortError");
      }
      return ok([{ title, year, posterUrl: "https://example.org/a" }]);
    },
  });
  expect(unwrap(await fill.execute(() => {}, controller.signal))).toEqual({
    total: 2,
    added: 1,
    skipped: 0,
    failed: 0,
  });
  expect(unwrap(await repo.list()).movies.map((movie) => movie.posterUrl)).toEqual([
    "https://example.org/a",
    undefined,
  ]);
});

it("fills only empty movie data fields from one catalog hit", async () => {
  const repo = new MemoryRepo([
    film("Такси", 1998, false, []),
    film("Alien", null, true, []),
    {
      ...film("Частично", 2000, false, []),
      imdbId: "tt0110912",
      posterUrl: "https://example.org/keep",
    },
    film("Пропуск", 2001, true, []),
    film("Ошибка", 2020, false, []),
    {
      ...film("Готово", 2022, false, []),
      imdbId: "tt0137523",
      posterUrl: "https://example.org/done",
      kinopoiskUrl: "https://www.kinopoisk.ru/film/1/",
    },
  ]);
  const fill = new FillMissingMovieData(repo, {
    async findMovieData(title) {
      if (title === "Ошибка") {
        return err({ kind: "kinopoisk_unavailable" });
      }
      if (title === "Пропуск") {
        return ok(null);
      }
      if (title === "Alien") {
        return ok({
          imdbId: "tt0078748",
          posterUrl: "https://example.org/alien",
          kinopoiskUrl: "https://www.kinopoisk.ru/film/386/",
        });
      }
      if (title === "Частично") {
        return ok({
          imdbId: "tt0000001",
          posterUrl: "https://example.org/other",
          kinopoiskUrl: "https://www.kinopoisk.ru/film/301/",
        });
      }
      return ok({
        imdbId: "tt0118799",
        posterUrl: "https://example.org/taxi",
        kinopoiskUrl: "https://www.kinopoisk.ru/film/342/",
      });
    },
  });
  const steps: PosterProgress[] = [];
  const report = unwrap(await fill.execute((step) => steps.push(step)));
  expect(steps.map((step) => step.added + step.skipped + step.failed)).toEqual([0, 1, 2, 3, 4, 5]);
  expect(report).toEqual({ total: 5, added: 3, skipped: 1, failed: 1 });
  expect(unwrap(await repo.list()).movies.map((movie) => [movie.imdbId, movie.posterUrl, movie.kinopoiskUrl])).toEqual([
    ["tt0118799", "https://example.org/taxi", "https://www.kinopoisk.ru/film/342/"],
    ["tt0078748", "https://example.org/alien", "https://www.kinopoisk.ru/film/386/"],
    ["tt0110912", "https://example.org/keep", "https://www.kinopoisk.ru/film/301/"],
    [undefined, undefined, undefined],
    [undefined, undefined, undefined],
    ["tt0137523", "https://example.org/done", "https://www.kinopoisk.ru/film/1/"],
  ]);
  expect(unwrap(await fill.execute(() => {}))).toEqual({ total: 2, added: 0, skipped: 1, failed: 1 });
});

it("stops a movie data fill on rejected credentials without rolling back a completed movie", async () => {
  const repo = new MemoryRepo([film("А", 2000, false, []), film("Б", 2000, true, [])]);
  const fill = new FillMissingMovieData(repo, {
    async findMovieData(title) {
      return title === "А"
        ? ok({ posterUrl: "https://example.org/a" })
        : err({ kind: "kinopoisk_key" });
    },
  });
  expect(await fill.execute(() => {})).toEqual(err({ kind: "kinopoisk_key" }));
  expect(unwrap(await repo.list()).movies[0].posterUrl).toBe("https://example.org/a");
});

it("stops a movie data fill on an exhausted Kinopoisk quota without rolling back a completed movie", async () => {
  const repo = new MemoryRepo([film("А", 2000, false, []), film("Б", 2000, true, [])]);
  const fill = new FillMissingMovieData(repo, {
    async findMovieData(title) {
      return title === "А"
        ? ok({ imdbId: "tt0118799" })
        : err({ kind: "kinopoisk_quota" });
    },
  });
  expect(await fill.execute(() => {})).toEqual(err({ kind: "kinopoisk_quota" }));
  expect(unwrap(await repo.list()).movies[0].imdbId).toBe("tt0118799");
});

it("keeps filling later movies after one document cannot be written", async () => {
  const repo = new MemoryRepo([film("Сбой", 2000, false, []), film("Такси", 1998, true, [])]);
  repo.failFillTitle = "Сбой";
  const fill = new FillMissingMovieData(repo, {
    async findMovieData(title) {
      return ok({
        imdbId: title === "Такси" ? "tt0118799" : "tt0000001",
        posterUrl: `https://example.org/${title}`,
        kinopoiskUrl: title === "Такси" ? "https://www.kinopoisk.ru/film/342/" : "https://www.kinopoisk.ru/film/1/",
      });
    },
  });
  expect(unwrap(await fill.execute(() => {}))).toEqual({ total: 2, added: 1, skipped: 0, failed: 1 });
  expect(unwrap(await repo.list()).movies.map((movie) => movie.posterUrl)).toEqual([
    undefined,
    "https://example.org/Такси",
  ]);
});

it("stops a movie data fill on cancel without treating the abort as a catalog miss", async () => {
  const repo = new MemoryRepo([film("А", 2000, false, []), film("Б", 2000, true, [])]);
  const controller = new AbortController();
  const fill = new FillMissingMovieData(repo, {
    async findMovieData(title) {
      if (title === "Б") {
        controller.abort();
        throw new DOMException("Aborted", "AbortError");
      }
      return ok({ posterUrl: "https://example.org/a" });
    },
  });
  expect(unwrap(await fill.execute(() => {}, controller.signal))).toEqual({
    total: 2,
    added: 1,
    skipped: 0,
    failed: 0,
  });
  expect(unwrap(await repo.list()).movies.map((movie) => movie.posterUrl)).toEqual([
    "https://example.org/a",
    undefined,
  ]);
});

it("sorts the festival catalog by every column", async () => {
  const repo = catalogRepo();
  const titles = async (sort: Sort) =>
    (await catalogOf(repo, sort)).movies.map((movie) => movie.title);

  expect(await titles({ key: "title", ascending: true })).toEqual([
    "Pizza Poltergeist, Grey Print",
    "Жених и три неразрезанных торта",
    "Кетчуп, поднятый из-под земли",
    "Кукла с вешалки секонд-хенда",
    "Тёща молчит, пылесос работает",
    "Черновик немого крика",
    "Шашлык, поданный на поминках",
  ]);
  expect(await titles({ key: "title", ascending: false })).toEqual([
    "Шашлык, поданный на поминках",
    "Черновик немого крика",
    "Тёща молчит, пылесос работает",
    "Кукла с вешалки секонд-хенда",
    "Кетчуп, поднятый из-под земли",
    "Жених и три неразрезанных торта",
    "Pizza Poltergeist, Grey Print",
  ]);
  expect(await titles({ key: "year", ascending: true })).toEqual([
    "Кетчуп, поднятый из-под земли",
    "Жених и три неразрезанных торта",
    "Pizza Poltergeist, Grey Print",
    "Тёща молчит, пылесос работает",
    "Шашлык, поданный на поминках",
    "Кукла с вешалки секонд-хенда",
    "Черновик немого крика",
  ]);
  expect(await titles({ key: "year", ascending: false })).toEqual([
    "Кукла с вешалки секонд-хенда",
    "Тёща молчит, пылесос работает",
    "Шашлык, поданный на поминках",
    "Pizza Poltergeist, Grey Print",
    "Жених и три неразрезанных торта",
    "Кетчуп, поднятый из-под земли",
    "Черновик немого крика",
  ]);
  expect(await titles({ key: "watched", ascending: true })).toEqual([
    "Pizza Poltergeist, Grey Print",
    "Кукла с вешалки секонд-хенда",
    "Тёща молчит, пылесос работает",
    "Черновик немого крика",
    "Шашлык, поданный на поминках",
    "Жених и три неразрезанных торта",
    "Кетчуп, поднятый из-под земли",
  ]);
  expect(await titles({ key: "watched", ascending: false })).toEqual([
    "Жених и три неразрезанных торта",
    "Кетчуп, поднятый из-под земли",
    "Pizza Poltergeist, Grey Print",
    "Кукла с вешалки секонд-хенда",
    "Тёща молчит, пылесос работает",
    "Черновик немого крика",
    "Шашлык, поданный на поминках",
  ]);
  expect(await titles({ key: "tags", ascending: true })).toEqual([
    "Шашлык, поданный на поминках",
    "Тёща молчит, пылесос работает",
    "Жених и три неразрезанных торта",
    "Кукла с вешалки секонд-хенда",
    "Кетчуп, поднятый из-под земли",
    "Черновик немого крика",
    "Pizza Poltergeist, Grey Print",
  ]);
  expect(await titles({ key: "tags", ascending: false })).toEqual([
    "Pizza Poltergeist, Grey Print",
    "Кетчуп, поднятый из-под земли",
    "Черновик немого крика",
    "Кукла с вешалки секонд-хенда",
    "Жених и три неразрезанных торта",
    "Тёща молчит, пылесос работает",
    "Шашлык, поданный на поминках",
  ]);
});

it("rejects an empty title and a year outside 1888 2100", async () => {
  const repo = emptyRepo();
  const add = new AddMovie(repo);

  expect(await add.execute(draft("   ", 2014, false, []))).toEqual({
    ok: false,
    error: { kind: "empty_title" },
  });
  expect(await add.execute(draft("Тёща молчит, пылесос работает", 1887, false, []))).toEqual({
    ok: false,
    error: { kind: "year_out_of_range" },
  });
  expect(await add.execute(draft("Тёща молчит, пылесос работает", 2101, false, []))).toEqual({
    ok: false,
    error: { kind: "year_out_of_range" },
  });

  const saved = unwrap(
    await add.execute(
      draft("  Тёща молчит, пылесос работает  ", 1888, false, [" быт ", "быт", "  ", "комедия"]),
    ),
  );
  expect(saved.title).toBe("Тёща молчит, пылесос работает");
  expect(saved.year).toBe(1888);
  expect(saved.tags).toEqual(["быт", "комедия"]);
  expect(unwrap(await repo.list()).movies).toHaveLength(1);
});

it("revises the title, year, and tags and leaves the file name", async () => {
  const repo = new MemoryRepo([film("Кейн", 1941, true, ["драма"], "rare")]);
  const id = unwrap(await repo.list()).movies[0]?.id;
  if (id === undefined) {
    throw new Error("missing film");
  }
  const revise = new ReviseMovie(repo);

  expect(await revise.execute(id, { title: "   ", year: 1941, tags: [] })).toEqual({
    ok: false,
    error: { kind: "empty_title" },
  });
  expect(await revise.execute(id, { title: "Гражданин Кейн", year: 1887, tags: [] })).toEqual({
    ok: false,
    error: { kind: "year_out_of_range" },
  });
  expect(await revise.execute(MovieId.new("нет.md"), { title: "Нет", year: 1941, tags: [] })).toEqual({
    ok: false,
    error: { kind: "movie_not_found" },
  });

  const saved = unwrap(
    await revise.execute(id, {
      title: "  Гражданин Кейн  ",
      year: null,
      tags: [" драма ", "8 / 10", "драма"],
    }),
  );
  expect(saved.id.asStr()).toBe("Кейн.md");
  expect(saved.title).toBe("Гражданин Кейн");
  expect(saved.year).toBeNull();
  expect(saved.watched).toBe(true);
  expect(saved.rarity).toBe("rare");
  expect(saved.tags).toEqual(["8/10", "драма"]);

  const stored = unwrap(await repo.list()).movies[0];
  expect(stored?.tags).toEqual(["драма", "8/10"]);
  expect(stored?.year).toBeNull();
});

it("removes one movie and reports a missing one", async () => {
  const repo = new MemoryRepo([film("Кейн", 1941, true, []), film("Другой", 2001, false, [])]);
  const id = unwrap(await repo.list()).movies.find((movie) => movie.title === "Кейн")?.id;
  if (id === undefined) {
    throw new Error("missing film");
  }
  const remove = new DeleteMovie(repo);

  expect(await remove.execute(id)).toEqual({ ok: true, value: undefined });
  expect(unwrap(await repo.list()).movies.map((movie) => movie.title)).toEqual(["Другой"]);
  expect(await remove.execute(id)).toEqual({
    ok: false,
    error: { kind: "movie_not_found" },
  });
});

it("shows a stored score first without rewriting it", async () => {
  const repo = new MemoryRepo([
    film("Комедия с оценкой", 2001, false, ["комедия", "8 / 10", "быт", "8/10", "2/10", "10 / 10"]),
    film("Без оценки", 2000, false, ["0/10", "11/10", "мой тег", "8 / 10 баллов"]),
  ]);

  const listed = await catalogOf(repo, { key: "title", ascending: true });
  expect(tagsOf(listed.movies, "Комедия с оценкой")).toEqual([
    "8/10",
    "2/10",
    "10/10",
    "комедия",
    "быт",
  ]);
  expect(tagsOf(listed.movies, "Без оценки")).toEqual(["0/10", "11/10", "мой тег", "8 / 10 баллов"]);
  expect(tagsOf(unwrap(await repo.list()).movies, "Комедия с оценкой")).toEqual([
    "комедия",
    "8 / 10",
    "быт",
    "8/10",
    "2/10",
    "10 / 10",
  ]);

  const picked = unwrap(await new PickRandomMovie(repo, new FixedPicker(0)).execute(randomQuery()));
  const movie = picked[0];
  if (movie === undefined) {
    throw new Error("missing pick");
  }
  expect(movie.title).toBe("Комедия с оценкой");
  expect(movie.tags).toEqual(["8/10", "2/10", "10/10", "комедия", "быт"]);
  const scored = unwrap(
    await new PickRandomMovie(repo, new FixedPicker(0)).execute(randomQuery({ tag: "8/10" })),
  );
  expect(scored.map((item) => item.title)).toEqual(["Комедия с оценкой"]);

  const updated = unwrap(await new SetWatched(repo).execute(movie.id, true));
  expect(updated.watched).toBe(true);
  expect(updated.tags).toEqual(["8/10", "2/10", "10/10", "комедия", "быт"]);
  expect(tagsOf(unwrap(await repo.list()).movies, "Комедия с оценкой")).toEqual([
    "комедия",
    "8 / 10",
    "быт",
    "8/10",
    "2/10",
    "10 / 10",
  ]);
});

it("stores a score without spaces and returns it first", async () => {
  const repo = emptyRepo();
  const saved = unwrap(
    await new AddMovie(repo).execute(
      draft("Ночной сеанс", 1999, false, ["хоррор", "  8 / 10  ", "8/10"]),
    ),
  );
  expect(saved.tags).toEqual(["8/10", "хоррор"]);
  expect(tagsOf(unwrap(await repo.list()).movies, "Ночной сеанс")).toEqual(["хоррор", "8/10"]);
});

it("sorts tags by the stored sequence when a score sits in the middle", async () => {
  const repo = new MemoryRepo([
    film("Яблоко", 2001, false, ["комедия", "1/10"]),
    film("Арбуз", 2002, false, ["драма", "9/10"]),
  ]);
  const titles = async (ascending: boolean) =>
    (await catalogOf(repo, { key: "tags", ascending })).movies;

  const ascending = await titles(true);
  expect(ascending.map((movie) => movie.title)).toEqual(["Арбуз", "Яблоко"]);
  expect(ascending[0]?.tags).toEqual(["9/10", "драма"]);
  expect(ascending[1]?.tags).toEqual(["1/10", "комедия"]);
});

it("toggles watched through the repository", async () => {
  const repo = catalogRepo();
  const id = MovieId.new("Жених и три неразрезанных торта.md");
  const updated = unwrap(await new SetWatched(repo).execute(id, false));
  expect(updated.watched).toBe(false);
  expect(updated.id.asStr()).toBe(id.asStr());
});

it("picks unwatched films inside the year window", async () => {
  const repo = catalogRepo();
  const names = async (query: RandomQuery, index: number) => {
    const picked = unwrap(await new PickRandomMovie(repo, new FixedPicker(index)).execute(query));
    return picked[0]?.title ?? null;
  };

  const unwatched = [
    "Pizza Poltergeist, Grey Print",
    "Кукла с вешалки секонд-хенда",
    "Тёща молчит, пылесос работает",
    "Черновик немого крика",
    "Шашлык, поданный на поминках",
  ];
  const picked = await Promise.all(unwatched.map((_, index) => names(randomQuery(), index)));
  expect(picked.sort()).toEqual([...unwatched].sort());

  expect(await names(randomQuery({ yearFrom: 1990, yearTo: 2005 }), 0)).toBe(
    "Pizza Poltergeist, Grey Print",
  );

  const from2014 = randomQuery({ yearFrom: 2014, yearTo: 2014 });
  expect(await names(from2014, 0)).toBe("Тёща молчит, пылесос работает");
  expect(await names(from2014, 1)).toBe("Шашлык, поданный на поминках");

  expect(await names(randomQuery({ yearFrom: 1980, yearTo: 1990 }), 0)).toBeNull();
});

it("picks several films and honors watched, an exact year, and a tag", async () => {
  const repo = catalogRepo();
  const titles = async (query: Partial<RandomQuery>) => {
    const picked = unwrap(
      await new PickRandomMovie(repo, new FixedPicker(0)).execute(randomQuery(query)),
    );
    return picked.map((movie) => movie.title);
  };

  expect(await titles({ count: 3 })).toEqual([
    "Тёща молчит, пылесос работает",
    "Шашлык, поданный на поминках",
    "Кукла с вешалки секонд-хенда",
  ]);
  expect(await titles({ watched: true, count: 3 })).toEqual([
    "Жених и три неразрезанных торта",
    "Кетчуп, поднятый из-под земли",
  ]);
  expect(await titles({ yearExact: 2014, count: 3 })).toEqual([
    "Тёща молчит, пылесос работает",
    "Шашлык, поданный на поминках",
  ]);
  expect(await titles({ yearExact: 2003, yearFrom: 2014, yearTo: 2014 })).toEqual([]);
  expect(await titles({ yearFrom: 2020, yearTo: 2010 })).toEqual([]);
  expect(await titles({ tag: "хоррор", count: 3 })).toEqual([
    "Кукла с вешалки секонд-хенда",
    "Pizza Poltergeist, Grey Print",
    "Черновик немого крика",
  ]);
  expect(await titles({ tag: "торт" })).toEqual([]);
  expect(await titles({ watched: true, tag: "торт" })).toEqual(["Жених и три неразрезанных торта"]);
  expect(await titles({ watched: null, count: 7 })).toEqual([
    "Тёща молчит, пылесос работает",
    "Шашлык, поданный на поминках",
    "Кукла с вешалки секонд-хенда",
    "Pizza Poltergeist, Grey Print",
    "Жених и три неразрезанных торта",
    "Кетчуп, поднятый из-под земли",
    "Черновик немого крика",
  ]);
});

it("picks only rated, only unrated, or one score", async () => {
  const repo = new MemoryRepo([
    film("Без оценки", 2001, false, ["быт"]),
    film("С оценкой", 2002, false, ["7/10", "быт"]),
    film("Чужой балл", 2003, false, ["0/10", "11/10"]),
  ]);
  const titles = async (rated: boolean | number | null) => {
    const picked = unwrap(
      await new PickRandomMovie(repo, new FixedPicker(0)).execute(randomQuery({ rated, count: 3 })),
    );
    return picked.map((movie) => movie.title);
  };

  expect(await titles(false)).toEqual(["Без оценки", "Чужой балл"]);
  expect(await titles(true)).toEqual(["С оценкой"]);
  expect(await titles(null)).toEqual(["Без оценки", "С оценкой", "Чужой балл"]);
  expect(await titles(7)).toEqual(["С оценкой"]);
  expect(await titles(4)).toEqual([]);
});

it("gives the same face to the same title and year", () => {
  const face = cardFace("  Белый   ", 2000);
  expect(face).toEqual(cardFace("белый", 2000));
  expect(face.pattern).toBe(1);
  expect(cardFace("Белый", 2001)).not.toEqual(face);
});

it("keeps a missing year on its own face", () => {
  const face = cardFace("Черновик немого крика", null);
  expect(face.pattern).toBe(3);
  expect(face).toEqual(cardFace("  Черновик   немого   крика ", null));
  // An omitted year is an empty field, not year 0. Pattern is only two bits,
  // so the titles below are ones whose patterns actually diverge.
  const distinct = ["Белый", "Edge", "Band", "Комедия"].find(
    (title) => cardFace(title, null).pattern !== cardFace(title, 0).pattern,
  );
  expect(distinct).toBeDefined();
  if (distinct !== undefined) {
    expect(cardFace(distinct, null)).not.toEqual(cardFace(distinct, 0));
  }
});

it("keeps the same pattern for the same title and year", () => {
  const edge = (year: number) => cardFace("Edge", year);
  expect(edge(42)).toEqual(cardFace("Edge", 42));
  expect(edge(42).pattern).toBe(3);
  expect(edge(31).pattern).toBe(1);
  expect(edge(48).pattern).toBe(2);
  expect(edge(9).pattern).toBe(1);

  const band = (year: number) => cardFace("Band", year);
  expect(band(1889).pattern).toBe(2);
  expect(band(1972).pattern).toBe(3);
});

it("sorts and filters cards without shrinking the catalog summary", async () => {
  const repo = catalogRepo();
  const open = async (
    sort: Sort,
    watched: boolean | null,
    tag: string | null,
    rarity: RarityFilter | null,
  ) =>
    unwrap(
      await new ListMovies(repo).execute({ sort, watched, tag, rarity, rated: null, title: null }),
    );
  const titles = (catalog: MovieCatalog) => catalog.movies.map((movie) => movie.title);
  const byTitle: Sort = { key: "title", ascending: true };
  const byRarity: Sort = { key: "rarity", ascending: true };

  const full = await open(byRarity, null, null, null);
  expect(full.total).toBe(7);
  expect(full.watchedCount).toBe(2);
  expect(full.catalogTags).toEqual(["быт", "комедия", "кукла", "пицца", "торт", "хоррор"]);
  // Nothing is stored yet, so every card is plain and the rarity column ties on the title.
  expect(titles(full)).toEqual([
    "Pizza Poltergeist, Grey Print",
    "Жених и три неразрезанных торта",
    "Кетчуп, поднятый из-под земли",
    "Кукла с вешалки секонд-хенда",
    "Тёща молчит, пылесос работает",
    "Черновик немого крика",
    "Шашлык, поданный на поминках",
  ]);

  const secretFirst = await open({ key: "rarity", ascending: false }, null, null, null);
  expect(titles(secretFirst)).toEqual(titles(full));

  const watched = await open(byTitle, true, null, null);
  expect(watched.total).toBe(7);
  expect(watched.watchedCount).toBe(2);
  expect(watched.catalogTags).toHaveLength(6);
  expect(titles(watched)).toEqual([
    "Жених и три неразрезанных торта",
    "Кетчуп, поднятый из-под земли",
  ]);

  const blank = await open(byTitle, null, "   ", null);
  expect(blank.movies).toHaveLength(7);

  const horror = await open(byTitle, null, "хоррор", null);
  expect(horror.total).toBe(7);
  expect(titles(horror)).toEqual([
    "Pizza Poltergeist, Grey Print",
    "Кетчуп, поднятый из-под земли",
    "Кукла с вешалки секонд-хенда",
    "Черновик немого крика",
  ]);

  const plain = await open(byTitle, null, null, "plain");
  expect(plain.total).toBe(7);
  expect(titles(plain)).toHaveLength(7);

  const holo = await open(byTitle, null, null, "holo_rare");
  expect(holo.total).toBe(7);
  expect(titles(holo)).toEqual([]);
});

it("ranks a stored rarity and treats a leftover random key as plain", async () => {
  const repo = new MemoryRepo([
    film("Без оценки", 2001, false, ["быт"], "secret_rare"),
    film("Без редкости", 2002, false, ["8/10"]),
    film("Обычная", 2003, false, ["2/10"], "common"),
    film("Белый", 2000, false, ["9/10"], "random"),
    film("Секрет", 2004, false, ["10/10"], "secret_rare"),
  ]);
  const open = async (sort: Sort, rarity: Rarity | "plain" | null) =>
    unwrap(
      await new ListMovies(repo).execute({ sort, watched: null, tag: null, rarity, rated: null, title: null }),
    );
  const titles = (catalog: MovieCatalog) => catalog.movies.map((movie) => movie.title);

  expect(titles(await open({ key: "rarity", ascending: true }, null))).toEqual([
    "Белый",
    "Без редкости",
    "Обычная",
    "Секрет",
    "Без оценки",
  ]);
  expect(titles(await open({ key: "rarity", ascending: false }, null))).toEqual([
    "Секрет",
    "Без оценки",
    "Обычная",
    "Белый",
    "Без редкости",
  ]);
  expect(titles(await open({ key: "title", ascending: true }, "plain"))).toEqual([
    "Без редкости",
    "Белый",
  ]);
  expect(titles(await open({ key: "title", ascending: true }, "secret_rare"))).toEqual([
    "Без оценки",
    "Секрет",
  ]);
  expect(titles(await open({ key: "title", ascending: true }, "uncommon"))).toEqual([]);
});

it("orders equal rarities by score, then by title", async () => {
  const repo = new MemoryRepo([
    film("Низкая", 2001, false, ["3/10"], "rare"),
    film("Высокая", 2002, false, ["9/10"], "rare"),
    film("Без оценки", 2003, false, ["быт"], "rare"),
    film("Та же оценка", 2004, false, ["9/10"], "rare"),
  ]);
  const titles = unwrap(
    await new ListMovies(repo).execute({
      sort: { key: "rarity", ascending: false },
      watched: null,
      tag: null,
      rarity: null,
      rated: null,
      title: null,
    }),
  ).movies.map((movie) => movie.title);
  expect(titles).toEqual(["Высокая", "Та же оценка", "Низкая", "Без оценки"]);
});

it("stores one score and leaves the rarity alone", async () => {
  const repo = new MemoryRepo([
    film("Комедия", 2001, false, ["быт", "8 / 10", "2/10"], "rare"),
  ]);
  const movie = unwrap(await repo.list()).movies[0];
  if (movie === undefined) {
    throw new Error("missing film");
  }
  const saved = unwrap(await new RateMovie(repo).execute(movie.id, 7));
  expect(saved.tags).toEqual(["7/10", "быт"]);
  expect(saved.rarity).toBe("rare");
  expect(unwrap(await repo.list()).movies[0]?.rarity).toBe("rare");
});

it("stores a rarity without a score", async () => {
  const repo = new MemoryRepo([film("Комедия", 2001, false, ["быт"])]);
  const movie = unwrap(await repo.list()).movies[0];
  if (movie === undefined) {
    throw new Error("missing film");
  }
  const saved = unwrap(await new SetRarity(repo).execute(movie.id, "rare"));
  expect(saved.tags).toEqual(["быт"]);
  expect(saved.rarity).toBe("rare");
  expect(unwrap(await repo.list()).movies[0]?.rarity).toBe("rare");
});

it("drops the score and leaves the other tags and the rarity", async () => {
  const repo = new MemoryRepo([
    film("Комедия", 2001, false, ["быт", "8 / 10", "2/10"], "rare"),
  ]);
  const movie = unwrap(await repo.list()).movies[0];
  if (movie === undefined) {
    throw new Error("missing film");
  }
  const saved = unwrap(await new ClearRating(repo).execute(movie.id));
  expect(saved.tags).toEqual(["быт"]);
  expect(saved.rarity).toBe("rare");
  expect(unwrap(await repo.list()).movies[0]?.tags).toEqual(["быт"]);
  expect(unwrap(await repo.list()).movies[0]?.rarity).toBe("rare");
});

it("rejects a score outside 1 to 10", async () => {
  const repo = new MemoryRepo([film("Комедия", 2001, false, [])]);
  const movie = unwrap(await repo.list()).movies[0];
  if (movie === undefined) {
    throw new Error("missing film");
  }
  expect(await new RateMovie(repo).execute(movie.id, 0)).toEqual({
    ok: false,
    error: { kind: "score_out_of_range" },
  });
  expect(await new RateMovie(repo).execute(movie.id, 11)).toEqual({
    ok: false,
    error: { kind: "score_out_of_range" },
  });
  expect(unwrap(await repo.list()).movies[0]?.tags).toEqual([]);
});

it("matches a score by its shown tag", async () => {
  const listed = unwrap(
    await new ListMovies(
      new MemoryRepo([film("Комедия с оценкой", 2001, false, ["комедия", "8 / 10"])]),
    ).execute({
      sort: { key: "title", ascending: true },
      watched: true,
      tag: "8/10",
      rarity: null,
      rated: null,
      title: null,
    }),
  );
  expect(listed.movies).toEqual([]);
  expect(listed.total).toBe(1);
  expect(listed.watchedCount).toBe(0);
  expect(listed.catalogTags).toEqual(["8/10", "комедия"]);

  const shown = unwrap(
    await new ListMovies(
      new MemoryRepo([
        film("Комедия с оценкой", 2001, true, ["комедия", "8 / 10", "быт"]),
        film("Без оценки", 2000, false, ["мой тег"]),
      ]),
    ).execute({
      sort: { key: "title", ascending: true },
      watched: null,
      tag: "8/10",
      rarity: null,
      rated: null,
      title: null,
    }),
  );
  expect(shown.movies).toHaveLength(1);
  const matched = shown.movies[0];
  if (matched === undefined) {
    throw new Error("missing movie");
  }
  expect(matched.title).toBe("Комедия с оценкой");
  expect(shown.total).toBe(2);
  expect(cardFace(matched.title, matched.year)).toEqual(cardFace("Комедия с оценкой", 2001));
});

it("filters the catalog by the stored score", async () => {
  const repo = new MemoryRepo([
    film("Восьмёрка", 2001, false, ["комедия", "8 / 10"]),
    film("Двойка", 2002, false, ["2/10", "быт"]),
    film("Без оценки", 2000, false, ["0/10", "мой тег"]),
  ]);
  const titles = async (rated: boolean | number | null) =>
    unwrap(
      await new ListMovies(repo).execute({
        sort: { key: "title", ascending: true },
        watched: null,
        tag: null,
        rarity: null,
        rated,
        title: null,
      }),
    ).movies.map((movie) => movie.title);

  expect(await titles(null)).toEqual(["Без оценки", "Восьмёрка", "Двойка"]);
  expect(await titles(false)).toEqual(["Без оценки"]);
  expect(await titles(8)).toEqual(["Восьмёрка"]);
  expect(await titles(2)).toEqual(["Двойка"]);
  expect(await titles(true)).toEqual(["Восьмёрка", "Двойка"]);
});

it("keeps movies whose title contains the query", async () => {
  const repo = new MemoryRepo([
    film("Интерстеллар", 2014, true, ["космос"]),
    film("Взвод", 1986, false, []),
    film("Белый", 2020, false, ["быт"]),
  ]);
  const listed = unwrap(
    await new ListMovies(repo).execute({
      sort: { key: "title", ascending: true },
      watched: null,
      tag: null,
      rarity: null,
      rated: null,
      title: "интер",
    }),
  );
  expect(listed.movies.map((movie) => movie.title)).toEqual(["Интерстеллар"]);
  expect(listed.total).toBe(3);
  expect(listed.watchedCount).toBe(1);
  expect(listed.catalogTags).toEqual(["быт", "космос"]);

  const blank = unwrap(
    await new ListMovies(repo).execute({
      sort: { key: "title", ascending: true },
      watched: null,
      tag: null,
      rarity: null,
      rated: null,
      title: "   ",
    }),
  );
  expect(blank.movies).toHaveLength(3);
  expect(blank.total).toBe(3);

  const unwatched = unwrap(
    await new ListMovies(repo).execute({
      sort: { key: "title", ascending: true },
      watched: false,
      tag: null,
      rarity: null,
      rated: null,
      title: "интер",
    }),
  );
  expect(unwatched.movies).toEqual([]);
  expect(unwatched.total).toBe(3);
  expect(unwatched.watchedCount).toBe(1);
  expect(unwatched.catalogTags).toEqual(["быт", "космос"]);
});

it("reads a title or a tag typed on the other keyboard layout", async () => {
  const repo = new MemoryRepo([
    film("Приветствие", 2010, false, ["быт"]),
    film("Молчание", 2011, false, ["привет"]),
    film("Pizza Night", 2012, false, []),
    film("Ghbdtn", 2013, false, []),
  ]);
  const titles = async (title: string) =>
    unwrap(await new ListMovies(repo).execute(query({ key: "title", ascending: true }, title))).movies.map(
      (movie) => movie.title,
    );

  expect(await titles("Ghbdtn")).toEqual(["Ghbdtn", "Приветствие", "Молчание"]);
  expect(await titles("GHBDTN")).toEqual(["Ghbdtn", "Приветствие", "Молчание"]);
  expect(await titles("зшяяф")).toEqual(["Pizza Night"]);
  expect(await titles("privet")).toEqual([]);
});

it("ranks a release year from that year outward, behind a title hit", async () => {
  const repo = new MemoryRepo([
    film("Архив", 1980, false, []),
    film("Ровно", 1984, true, []),
    film("Позже", 1985, false, []),
    film("Раньше", 1983, false, []),
    film("Без года", null, false, []),
    film("Название 1984", 1970, false, []),
    film("Ещё 1984", 1990, false, []),
    film("Лента 1984", 1984, false, []),
    film("С тегом", 2000, false, ["1984"]),
  ]);
  const listed = unwrap(
    await new ListMovies(repo).execute(query({ key: "year", ascending: true }, "1984")),
  );
  expect(listed.movies.map((movie) => movie.title)).toEqual([
    "Лента 1984",
    "Ещё 1984",
    "Название 1984",
    "С тегом",
    "Ровно",
    "Раньше",
    "Позже",
    "Архив",
    "Без года",
  ]);
  expect(listed.total).toBe(9);

  const unwatched = unwrap(
    await new ListMovies(repo).execute({
      sort: { key: "year", ascending: true },
      watched: false,
      tag: null,
      rarity: null,
      rated: null,
      title: " 1984 ",
    }),
  );
  expect(unwatched.movies.map((movie) => movie.title)).toEqual([
    "Лента 1984",
    "Ещё 1984",
    "Название 1984",
    "С тегом",
    "Раньше",
    "Позже",
    "Архив",
    "Без года",
  ]);

  const text = unwrap(
    await new ListMovies(repo).execute(query({ key: "title", ascending: true }, "1887")),
  );
  expect(text.movies).toEqual([]);
});

it("ranks a tag or a score behind a title hit", async () => {
  const repo = new MemoryRepo([
    film("Комедия нравов", 2001, false, ["драма"]),
    film("Драма", 2002, false, ["комедия", "8 / 10"]),
    film("Боевик", 2003, false, ["экшен"]),
    film("Счёт 7/10", 2004, false, ["драма"]),
    film("Ровно семь", 2005, false, ["7 / 10"]),
    film("Семь из десяти", 2006, false, ["7/10", "быт"]),
  ]);
  const titles = async (title: string) =>
    unwrap(await new ListMovies(repo).execute(query({ key: "title", ascending: true }, title))).movies.map(
      (movie) => movie.title,
    );

  expect(await titles("комедия")).toEqual(["Комедия нравов", "Драма"]);
  expect(await titles("экш")).toEqual(["Боевик"]);
  expect(await titles("7/10")).toEqual(["Счёт 7/10", "Ровно семь", "Семь из десяти"]);
  expect(await titles("7 / 10")).toEqual(["Счёт 7/10", "Ровно семь", "Семь из десяти"]);
  expect(await titles("8/10")).toEqual(["Драма"]);
});

it("finds a title or a tag with a typo and keeps an exact title ahead", async () => {
  const repo = new MemoryRepo([
    film("Привет", 2010, false, []),
    film("Провет", 2011, false, []),
    film("Молчание", 2012, false, ["привет"]),
    film("Ёлка", 2013, false, []),
    film("Зима", 2014, false, ["ёлка"]),
    film("Интерстеллар", 2014, false, []),
    film("Взвод", 1986, false, []),
    film("Черновик немого крика", 1999, false, ["хоррор"]),
  ]);
  const titles = async (title: string) =>
    unwrap(await new ListMovies(repo).execute(query({ key: "title", ascending: true }, title))).movies.map(
      (movie) => movie.title,
    );

  expect(await titles("привет")).toEqual(["Привет", "Провет", "Молчание"]);
  expect(await titles("првиет")).toEqual(["Привет", "Провет", "Молчание"]);
  expect(await titles("привт")).toEqual(["Привет", "Молчание"]);
  expect(await titles("привеет")).toEqual(["Привет", "Провет", "Молчание"]);
  expect(await titles("прветт")).toEqual(["Привет", "Провет", "Молчание"]);
  expect(await titles("пвет")).toEqual([]);
  expect(await titles("бю")).toEqual([]);
  expect(await titles("елка")).toEqual(["Ёлка", "Зима"]);
  expect(await titles("елко")).toEqual(["Ёлка", "Зима"]);
  expect(await titles("интрстелар")).toEqual(["Интерстеллар"]);
  expect(await titles("интр")).toEqual(["Интерстеллар"]);
  expect(await titles("немого крка")).toEqual(["Черновик немого крика"]);
  expect(await titles("хорор")).toEqual(["Черновик немого крика"]);
  expect(await titles("взводддд")).toEqual([]);
});

it("keeps the first file when a name is repeated and leaves the library when nothing qualifies", async () => {
  const archive = new MemoryArchive();
  archive.documents = [{ name: "kept.md", text: "stay" }];
  const importer = new ImportLibrary(archive);

  const empty = unwrap(
    await importer.execute([
      { name: "notes.txt", text: "no" },
      { name: "../outside.md", text: "no" },
      { name: "", text: "no" },
    ]),
  );
  expect(empty.stored).toBe(0);
  expect(archive.replaced).toBe(0);
  expect(archive.documents).toEqual([{ name: "kept.md", text: "stay" }]);

  const imported = unwrap(
    await importer.execute([
      { name: "a.md", text: "first" },
      { name: "a.md", text: "second" },
      { name: "b.md", text: "yes" },
      { name: "plain.txt", text: "no" },
    ]),
  );
  expect(imported.stored).toBe(2);
  expect(imported.skipped).toEqual(["a.md", "plain.txt"]);
  expect(archive.documents).toEqual([
    { name: "a.md", text: "first" },
    { name: "b.md", text: "yes" },
  ]);
});

it("clears every stored movie document", async () => {
  const archive = new MemoryArchive();
  archive.documents = [
    { name: "a.md", text: "first" },
    { name: "b.md", text: "second" },
  ];
  unwrap(await new ClearLibrary(archive).execute());
  expect(archive.documents).toEqual([]);
  expect(archive.replaced).toBe(1);
});

async function catalogOf(repo: MovieRepository, sort: Sort): Promise<MovieCatalog> {
  return unwrap(await new ListMovies(repo).execute(query(sort)));
}

function query(sort: Sort, title: string | null = null): CatalogQuery {
  return { sort, watched: null, tag: null, rarity: null, rated: null, title };
}

function draft(title: string, year: number, watched: boolean, tags: string[]): NewMovie {
  return { title, year, watched, tags };
}

function catalogRepo(): MemoryRepo {
  return new MemoryRepo(catalog());
}

function emptyRepo(): MemoryRepo {
  return new MemoryRepo([]);
}

/** Stored out of title order so the sort tests have something to rearrange. */
function catalog(): Movie[] {
  return [
    film("Тёща молчит, пылесос работает", 2014, false, ["комедия", "быт"]),
    film("Шашлык, поданный на поминках", 2014, false, ["комедия"]),
    film("Кукла с вешалки секонд-хенда", 2021, false, ["кукла", "хоррор"]),
    film("Pizza Poltergeist, Grey Print", 2003, false, ["хоррор", "пицца"]),
    film("Жених и три неразрезанных торта", 1998, true, ["комедия", "торт"]),
    film("Кетчуп, поднятый из-под земли", 1986, true, ["хоррор"]),
    film("Черновик немого крика", null, false, ["хоррор"]),
  ];
}

function tagsOf(movies: Movie[], title: string): string[] {
  const movie = movies.find((item) => item.title === title);
  if (movie === undefined) {
    throw new Error(title);
  }
  return movie.tags;
}

function film(
  title: string,
  year: number | null,
  watched: boolean,
  tags: string[],
  rarity: Movie["rarity"] = null,
): Movie {
  return {
    id: MovieId.new(`${title}.md`),
    title,
    year,
    watched,
    tags,
    rarity,
  };
}

function randomQuery(query: Partial<RandomQuery> = {}): RandomQuery {
  return {
    watched: false,
    count: 1,
    yearFrom: null,
    yearExact: null,
    yearTo: null,
    tag: null,
    rated: null,
    ...query,
  };
}

function unwrap<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(result.error.kind);
  }
  return result.value;
}

class MemoryRepo implements MovieRepository {
  failFillTitle: string | null = null;

  constructor(private readonly movies: Movie[]) {}

  async list(): Promise<Result<MovieList>> {
    return ok({ movies: this.movies.map(cloneMovie), warnings: [] });
  }

  async add(movie: NewMovie): Promise<Result<Movie>> {
    const saved = film(movie.title, movie.year, movie.watched, [...movie.tags]);
    saved.posterUrl = movie.posterUrl;
    saved.imdbId = movie.imdbId;
    saved.kinopoiskUrl = movie.kinopoiskUrl;
    saved.alternativePosterUrl = movie.alternativePosterUrl;
    this.movies.push(saved);
    return ok(cloneMovie(saved));
  }

  async setWatched(id: MovieId, watched: boolean): Promise<Result<Movie>> {
    const movie = this.movies.find((item) => item.id.asStr() === id.asStr());
    if (movie === undefined) {
      return { ok: false, error: { kind: "movie_not_found" } };
    }
    movie.watched = watched;
    return ok(cloneMovie(movie));
  }

  async revise(id: MovieId, revision: MovieRevision): Promise<Result<Movie>> {
    const movie = this.movies.find((item) => item.id.asStr() === id.asStr());
    if (movie === undefined) {
      return { ok: false, error: { kind: "movie_not_found" } };
    }
    movie.title = revision.title;
    movie.year = revision.year;
    movie.tags = [...revision.tags];
    return ok(cloneMovie(movie));
  }

  async remove(id: MovieId): Promise<Result<void>> {
    const index = this.movies.findIndex((item) => item.id.asStr() === id.asStr());
    if (index < 0) {
      return { ok: false, error: { kind: "movie_not_found" } };
    }
    this.movies.splice(index, 1);
    return ok(undefined);
  }

  async fillPoster(expected: Movie, url: string): Promise<Result<boolean>> {
    if (this.failFillTitle === expected.title) {
      return err({ kind: "io" });
    }
    const movie = this.movies.find((item) => item.id.asStr() === expected.id.asStr());
    if (!movie || movie.posterUrl || movie.title !== expected.title || movie.year !== expected.year) {
      return ok(false);
    }
    movie.posterUrl = url;
    return ok(true);
  }

  async fillImdbId(expected: Movie, imdbId: string): Promise<Result<boolean>> {
    const movie = this.movies.find((item) => item.id.asStr() === expected.id.asStr());
    if (!movie || movie.imdbId || movie.title !== expected.title || movie.year !== expected.year) {
      return ok(false);
    }
    movie.imdbId = imdbId;
    return ok(true);
  }

  async fillKinopoiskUrl(expected: Movie, url: string): Promise<Result<boolean>> {
    const movie = this.movies.find((item) => item.id.asStr() === expected.id.asStr());
    if (!movie || movie.kinopoiskUrl || movie.title !== expected.title || movie.year !== expected.year) {
      return ok(false);
    }
    movie.kinopoiskUrl = url;
    return ok(true);
  }

  async fillAlternativePoster(expected: Movie, url: string): Promise<Result<boolean>> {
    const movie = this.movies.find((item) => item.id.asStr() === expected.id.asStr());
    if (!movie || movie.alternativePosterUrl || movie.title !== expected.title || movie.year !== expected.year) {
      return ok(false);
    }
    movie.alternativePosterUrl = url;
    return ok(true);
  }

  async setRating(id: MovieId, score: number | null): Promise<Result<Movie>> {
    const movie = this.movies.find((item) => item.id.asStr() === id.asStr());
    if (movie === undefined) {
      return { ok: false, error: { kind: "movie_not_found" } };
    }
    movie.tags = score === null ? dropScore(movie.tags) : replaceScore(movie.tags, score);
    return ok(cloneMovie(movie));
  }

  async setRarity(id: MovieId, rarity: Movie["rarity"]): Promise<Result<Movie>> {
    const movie = this.movies.find((item) => item.id.asStr() === id.asStr());
    if (movie === undefined) {
      return { ok: false, error: { kind: "movie_not_found" } };
    }
    movie.rarity = rarity;
    return ok(cloneMovie(movie));
  }
}

function cloneMovie(movie: Movie): Movie {
  return {
    ...movie,
    tags: [...movie.tags],
  };
}

class FixedPicker implements IndexPicker {
  constructor(private readonly index: number) {}

  pick(len: number): number | null {
    if (len === 0) {
      return null;
    }
    return this.index;
  }
}

class MemoryArchive implements LibraryArchive {
  documents: LibraryDocument[] = [];
  replaced = 0;

  async replace(documents: LibraryDocument[]): Promise<Result<void>> {
    this.documents = documents.map((document) => ({ ...document }));
    this.replaced += 1;
    return ok(undefined);
  }

  async readAll(): Promise<Result<LibraryDocument[]>> {
    return ok(this.documents.map((document) => ({ ...document })));
  }
}
