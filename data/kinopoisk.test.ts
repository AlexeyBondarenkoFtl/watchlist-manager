import { afterEach, expect, it, vi } from "vitest";

import { Kinopoisk } from "./kinopoisk";

afterEach(() => vi.unstubAllGlobals());

it("sends the key in a header, maps titles and keeps only the requested year", async () => {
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
          posterUrl: "https://kinopoiskapiunofficial.tech/images/posters/kp/123.jpg",
        },
        { nameRu: "Такси 2", nameEn: "Taxi 2", year: "2000", posterUrl: "https://example.org/two.jpg" },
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
