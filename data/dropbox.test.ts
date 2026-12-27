import { afterEach, expect, it, vi } from "vitest";

import { contentHash } from "./contentHash";
import { DropboxClient, dropboxRedirectUri } from "./dropbox";
import { parseSettingsDocument, renderSettingsDocument } from "./settingsDocument";

afterEach(() => vi.unstubAllGlobals());

it("picks the registered Dropbox redirect for each allowed origin", () => {
  expect(dropboxRedirectUri("http://127.0.0.1:1420")).toBe("http://127.0.0.1:1420/");
  expect(dropboxRedirectUri("http://localhost:1420")).toBe("http://localhost:1420/");
  expect(dropboxRedirectUri("https://alexeybondarenkoftl.github.io")).toBe(
    "https://alexeybondarenkoftl.github.io/watchlist-manager/",
  );
  expect(dropboxRedirectUri("http://example.test")).toBeNull();
});

it("lists the app folder root with CORS query parameters", async () => {
  const calls: URL[] = [];
  vi.stubGlobal("fetch", async (input: string | URL) => {
    const url = new URL(String(input));
    calls.push(url);
    return Response.json({
      entries: [
        {
          ".tag": "file",
          name: "Белый.md",
          rev: "revrevrev",
          content_hash: "a".repeat(64),
          path_display: "/Белый.md",
        },
        {
          ".tag": "file",
          name: "settings.json",
          rev: "revsettings",
          content_hash: "b".repeat(64),
          path_display: "/settings.json",
        },
      ],
      cursor: "cursor",
      has_more: false,
    });
  });
  const client = new DropboxClient(async () => ({ ok: true, value: "token" }));
  const listed = await client.list();
  expect(listed.ok && listed.value.files.map((file) => file.name)).toEqual(["Белый.md", "settings.json"]);
  expect(calls[0]?.searchParams.get("authorization")).toBe("Bearer token");
  expect(calls[0]?.searchParams.get("reject_cors_preflight")).toBe("true");
  expect(calls[0]?.origin + calls[0]?.pathname).toBe("https://api.dropboxapi.com/2/files/list_folder");
});

it("hashes an empty Dropbox file as the documented digest", async () => {
  expect(await contentHash("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
});

it("keeps unknown settings keys when the Kinopoisk entry changes", () => {
  const parsed = parseSettingsDocument(`{"theme":"dark","kinopoisk":{"key":"one","valid":true}}`);
  expect(parsed?.kinopoisk).toEqual({ key: "one", valid: true });
  const rendered = renderSettingsDocument(parsed, { key: "two", valid: true }, parsed?.fanart ?? null);
  expect(JSON.parse(rendered)).toEqual({ theme: "dark", kinopoisk: { key: "two", valid: true } });
});

it("keeps the Fanart entry when the Kinopoisk key changes", () => {
  const parsed = parseSettingsDocument(
    `{"fanart":{"key":"fan","valid":true,"alternativePosters":true},"kinopoisk":{"key":"one","valid":true}}`,
  );
  expect(parsed?.fanart).toEqual({ key: "fan", valid: true, alternativePosters: true });
  const rendered = renderSettingsDocument(parsed, { key: "two", valid: true }, parsed?.fanart ?? null);
  expect(JSON.parse(rendered)).toEqual({
    fanart: { key: "fan", valid: true, alternativePosters: true },
    kinopoisk: { key: "two", valid: true },
  });
});
