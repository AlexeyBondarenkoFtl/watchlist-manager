import { afterEach, expect, it, vi } from "vitest";

import { Kinopoisk } from "./kinopoisk";

afterEach(() => vi.unstubAllGlobals());

it("sends the key in a header, maps titles and keeps years within one year", async () => {
  const calls: { url: URL; key: string | null }[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    calls.push({ url: new URL(url), key: headers.get("X-API-KEY") });
    return Response.json({
      films: [
        {
          nameRu: "Такси",
          nameEn: "Taxi",
          year: "1998",
          filmId: 342,
          posterUrl: "https://kinopoiskapiunofficial.tech/images/posters/kp/123.jpg",
        },
        { nameRu: "Такси 2", nameEn: "Taxi 2", year: "2000", posterUrl: "https://example.org/two.jpg" },
        {
          nameRu: "Такси рядом",
          nameEn: "Taxi Nearby",
          year: "1997",
          filmId: 343,
          posterUrl: "https://example.org/near.jpg",
        },
        { nameRu: "Такси далеко", nameEn: "Taxi Far", year: "1996", posterUrl: "https://example.org/far.jpg" },
        { nameRu: "", nameEn: "Taxi Blues", year: "1990-1991", posterUrl: "https://example.org/blues.jpg" },
        { nameRu: "Без постера", year: 1998, posterUrl: "https://kinopoiskapiunofficial.tech/images/posters/kp/no-poster.png" },
        { nameRu: null },
      ],
    });
  });
  const kinopoisk = new Kinopoisk("test-only");
  expect(await kinopoisk.search("Такс", 1998)).toEqual({
    ok: true,
    value: [
      {
        title: "Такси",
        originalTitle: "Taxi",
        year: 1998,
        posterUrl: "https://kinopoiskapiunofficial.tech/images/posters/kp/123.jpg",
        kinopoiskUrl: "https://www.kinopoisk.ru/film/342/",
      },
      {
        title: "Такси рядом",
        originalTitle: "Taxi Nearby",
        year: 1997,
        posterUrl: "https://example.org/near.jpg",
        kinopoiskUrl: "https://www.kinopoisk.ru/film/343/",
      },
      { title: "Без постера", originalTitle: undefined, year: 1998, posterUrl: undefined },
    ],
  });
  await kinopoisk.search("Такси & Ко", null);
  expect(calls[0].url.pathname).toBe("/api/v2.1/films/search-by-keyword");
  expect(calls[0].url.searchParams.get("keyword")).toBe("Такс");
  expect(calls[0].url.searchParams.has("api_key")).toBe(false);
  expect(calls[0].key).toBe("test-only");
  expect(calls[1].url.searchParams.get("keyword")).toBe("Такси & Ко");
});

it("distinguishes rejected keys, daily quota, rate limits and temporary failures", async () => {
  const kinopoisk = new Kinopoisk("test-only");
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(Response.json({ films: [] }))
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
    .mockResolvedValueOnce(new Response(null, { status: 402 }))
    .mockResolvedValueOnce(new Response(null, { status: 429 }))
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(Response.json({ films: [] })));
  expect((await kinopoisk.validate()).ok).toBe(true);
  expect(await kinopoisk.validate()).toEqual({ ok: false, error: { kind: "kinopoisk_key" } });
  expect(await kinopoisk.search("А", null)).toEqual({ ok: false, error: { kind: "kinopoisk_key" } });
  expect(await kinopoisk.search("Б", null)).toEqual({ ok: false, error: { kind: "kinopoisk_quota" } });
  expect(await kinopoisk.search("В", null)).toEqual({ ok: false, error: { kind: "kinopoisk_limit" } });
  expect(await kinopoisk.search("Г", null)).toEqual({ ok: false, error: { kind: "kinopoisk_unavailable" } });
  expect(await kinopoisk.search("Д", null)).toEqual({ ok: true, value: [] });
});

it("reads an IMDb id from the v2.2 catalog and asks for film details when the list omits it", async () => {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    calls.push(url);
    if (url.includes("/api/v2.2/films/301")) {
      return Response.json({ kinopoiskId: 301, imdbId: "tt0133093" });
    }
    return Response.json({
      items: [
        { nameRu: "Такси 2", nameOriginal: "Taxi 2", year: 2000, kinopoiskId: 400, imdbId: "tt0185431" },
        { nameRu: "Матрица", nameOriginal: "The Matrix", year: 1999, kinopoiskId: 301, imdbId: null },
      ],
    });
  });
  const kinopoisk = new Kinopoisk("test-only");
  expect(await kinopoisk.findImdbId("Матрица", 1999)).toEqual({ ok: true, value: "tt0133093" });
  expect(calls[0]).toContain("/api/v2.2/films?");
  expect(calls[1]).toContain("/api/v2.2/films/301");
  expect(await kinopoisk.findImdbId("Нет такого", 1999)).toEqual({ ok: true, value: null });
});

it("builds a Kinopoisk page URL from the catalog id", async () => {
  vi.stubGlobal("fetch", async () =>
    Response.json({
      items: [
        { nameRu: "Такси 2", nameOriginal: "Taxi 2", year: 2000, kinopoiskId: 400, imdbId: "tt0185431" },
        { nameRu: "Матрица", nameOriginal: "The Matrix", year: 1999, kinopoiskId: 301, imdbId: null },
      ],
    }),
  );
  const kinopoisk = new Kinopoisk("test-only");
  expect(await kinopoisk.findKinopoiskUrl("Матрица", 1999)).toEqual({
    ok: true,
    value: "https://www.kinopoisk.ru/film/301/",
  });
  expect(await kinopoisk.findKinopoiskUrl("Нет такого", 1999)).toEqual({ ok: true, value: null });
});

it("reads IMDb id, poster and Kinopoisk URL from one v2.2 catalog hit", async () => {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    calls.push(url);
    return Response.json({
      items: [
        {
          nameRu: "Матрица",
          nameOriginal: "The Matrix",
          year: 1999,
          kinopoiskId: 301,
          imdbId: "tt0133093",
          posterUrl: "http://kinopoiskapiunofficial.tech/images/posters/kp/301.jpg",
        },
      ],
    });
  });
  const kinopoisk = new Kinopoisk("test-only");
  expect(await kinopoisk.findMovieData("Матрица", 1999)).toEqual({
    ok: true,
    value: {
      imdbId: "tt0133093",
      posterUrl: "https://kinopoiskapiunofficial.tech/images/posters/kp/301.jpg",
      kinopoiskUrl: "https://www.kinopoisk.ru/film/301/",
    },
  });
  expect(calls).toHaveLength(1);
  expect(calls[0]).toContain("/api/v2.2/films?");
});

it("reads movie data from the film card when the Kinopoisk URL is already known", async () => {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    calls.push(url);
    return Response.json({
      kinopoiskId: 301,
      imdbId: "tt0133093",
      posterUrl: "https://kinopoiskapiunofficial.tech/images/posters/kp/301.jpg",
    });
  });
  const kinopoisk = new Kinopoisk("test-only");
  expect(await kinopoisk.findMovieData("Матрица", 1999, "https://www.kinopoisk.ru/film/301/")).toEqual({
    ok: true,
    value: {
      imdbId: "tt0133093",
      posterUrl: "https://kinopoiskapiunofficial.tech/images/posters/kp/301.jpg",
      kinopoiskUrl: "https://www.kinopoisk.ru/film/301/",
    },
  });
  expect(calls).toEqual(["https://kinopoiskapiunofficial.tech/api/v2.2/films/301"]);
});

it("asks for film details only when the catalog list omits the IMDb id", async () => {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    calls.push(url);
    if (url.includes("/api/v2.2/films/301")) {
      return Response.json({ kinopoiskId: 301, imdbId: "tt0133093" });
    }
    return Response.json({
      items: [
        {
          nameRu: "Матрица",
          nameOriginal: "The Matrix",
          year: 1999,
          kinopoiskId: 301,
          imdbId: null,
          posterUrl: "https://kinopoiskapiunofficial.tech/images/posters/kp/301.jpg",
        },
      ],
    });
  });
  const kinopoisk = new Kinopoisk("test-only");
  expect(await kinopoisk.findMovieData("Матрица", 1999)).toEqual({
    ok: true,
    value: {
      imdbId: "tt0133093",
      posterUrl: "https://kinopoiskapiunofficial.tech/images/posters/kp/301.jpg",
      kinopoiskUrl: "https://www.kinopoisk.ru/film/301/",
    },
  });
  expect(calls[0]).toContain("/api/v2.2/films?");
  expect(calls[1]).toContain("/api/v2.2/films/301");
});

it("matches a catalog film when the year is off by one and the title spelling differs", async () => {
  vi.stubGlobal("fetch", async () =>
    Response.json({
      items: [
        {
          nameRu: "Человек-паук",
          nameEn: "Spider-Man",
          nameOriginal: "Spider-Man",
          year: 2002,
          kinopoiskId: 838,
          imdbId: "tt0145487",
          posterUrl: "https://kinopoiskapiunofficial.tech/images/posters/kp/838.jpg",
        },
      ],
    }),
  );
  const kinopoisk = new Kinopoisk("test-only");
  expect(await kinopoisk.findMovieData("Человек паук", 2003)).toEqual({
    ok: true,
    value: {
      imdbId: "tt0145487",
      posterUrl: "https://kinopoiskapiunofficial.tech/images/posters/kp/838.jpg",
      kinopoiskUrl: "https://www.kinopoisk.ru/film/838/",
    },
  });
  expect(await kinopoisk.findKinopoiskUrl("Spider Man", 2001)).toEqual({
    ok: true,
    value: "https://www.kinopoisk.ru/film/838/",
  });
  expect(await kinopoisk.findImdbId("Ёлки", 2002)).toEqual({ ok: true, value: null });
});

it("prefers the exact year and skips two equally close catalog hits", async () => {
  vi.stubGlobal("fetch", async () =>
    Response.json({
      items: [
        { nameRu: "Дюна", nameOriginal: "Dune", year: 2020, kinopoiskId: 1, imdbId: "tt0000001" },
        { nameRu: "Дюна", nameOriginal: "Dune", year: 2021, kinopoiskId: 2, imdbId: "tt1160419" },
        { nameRu: "Дюна", nameOriginal: "Dune", year: 2022, kinopoiskId: 3, imdbId: "tt0000003" },
      ],
    }),
  );
  const kinopoisk = new Kinopoisk("test-only");
  expect(await kinopoisk.findKinopoiskUrl("Дюна", 2021)).toEqual({
    ok: true,
    value: "https://www.kinopoisk.ru/film/2/",
  });
  expect(await kinopoisk.findKinopoiskUrl("Дюна", 2019)).toEqual({
    ok: true,
    value: "https://www.kinopoisk.ru/film/1/",
  });
  expect(await kinopoisk.findKinopoiskUrl("Дюна", 2018)).toEqual({ ok: true, value: null });
  expect(await kinopoisk.findKinopoiskUrl("Дюна: часть", 2021)).toEqual({ ok: true, value: null });
});

it("skips a catalog title when two films are equally close in year", async () => {
  vi.stubGlobal("fetch", async () =>
    Response.json({
      items: [
        { nameRu: "Дюна", nameOriginal: "Dune", year: 2019, kinopoiskId: 1, imdbId: "tt0000001" },
        { nameRu: "Дюна", nameOriginal: "Dune", year: 2021, kinopoiskId: 2, imdbId: "tt1160419" },
      ],
    }),
  );
  const kinopoisk = new Kinopoisk("test-only");
  expect(await kinopoisk.findKinopoiskUrl("Дюна", 2020)).toEqual({ ok: true, value: null });
});

it("matches a catalog title after dropping a leading article and extra punctuation", async () => {
  vi.stubGlobal("fetch", async () =>
    Response.json({
      items: [
        {
          nameRu: "Матрица",
          nameOriginal: "The Matrix",
          year: 1999,
          kinopoiskId: 301,
          imdbId: "tt0133093",
        },
      ],
    }),
  );
  const kinopoisk = new Kinopoisk("test-only");
  expect(await kinopoisk.findKinopoiskUrl("Matrix!", 1999)).toEqual({
    ok: true,
    value: "https://www.kinopoisk.ru/film/301/",
  });
  expect(await kinopoisk.findKinopoiskUrl("Матрица", 1997)).toEqual({ ok: true, value: null });
});

it("does not treat a user cancel as a temporary Kinopoisk failure", async () => {
  const controller = new AbortController();
  controller.abort();
  vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) => {
    if (init?.signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    return Response.json({ films: [] });
  });
  const kinopoisk = new Kinopoisk("test-only", controller.signal);
  await expect(kinopoisk.search("Такси", 1998)).rejects.toMatchObject({ name: "AbortError" });
});
