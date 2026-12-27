import { afterEach, expect, it, vi } from "vitest";

import { Fanart } from "./fanart";

afterEach(() => vi.unstubAllGlobals());

it("asks Fanart by IMDb id and picks a Russian poster with the most likes", async () => {
  const calls: URL[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    calls.push(new URL(url));
    return Response.json({
      movieposter: [
        { url: "https://assets.fanart.tv/en-low.jpg", lang: "en", likes: "20" },
        { url: "https://assets.fanart.tv/ru-low.jpg", lang: "ru", likes: "2" },
        { url: "https://assets.fanart.tv/ru-high.jpg", lang: "ru", likes: "9" },
        { url: "http://assets.fanart.tv/bad.jpg", lang: "ru", likes: "99" },
      ],
    });
  });
  const fanart = new Fanart("test-only");
  expect(await fanart.posterFor("tt0137523")).toEqual({
    ok: true,
    value: "https://assets.fanart.tv/ru-high.jpg",
  });
  expect(calls[0]?.pathname).toBe("/v3.2/movies/tt0137523");
  expect(calls[0]?.searchParams.get("api_key")).toBe("test-only");
  expect(calls[0]?.searchParams.get("source")).toBe("imdb");
});

it("treats a missing movie as no poster and a rejected key as a refusal", async () => {
  const fanart = new Fanart("test-only");
  vi.stubGlobal(
    "fetch",
    vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(Response.json({ name: "Fight Club" })),
  );
  expect(await fanart.posterFor("tt0000000")).toEqual({ ok: true, value: null });
  expect(await fanart.posterFor("tt0137523")).toEqual({ ok: false, error: { kind: "fanart_key" } });
  expect(await fanart.posterFor("tt0137523")).toEqual({ ok: false, error: { kind: "fanart_limit" } });
  expect(await fanart.posterFor("tt0137523")).toEqual({ ok: false, error: { kind: "fanart_unavailable" } });
  expect((await fanart.validate()).ok).toBe(true);
});

it("does not treat a user cancel as a temporary Fanart failure", async () => {
  const controller = new AbortController();
  controller.abort();
  vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) => {
    if (init?.signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    return Response.json({ movieposter: [] });
  });
  const fanart = new Fanart("test-only", controller.signal);
  await expect(fanart.posterFor("tt0137523")).rejects.toMatchObject({ name: "AbortError" });
});
