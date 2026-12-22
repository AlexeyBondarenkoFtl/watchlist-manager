import { expect, it } from "vitest";

import { hashForTab, readPlace, samePlace, tabFromHash, tabPlace, writeState } from "./place";

it("reads an empty hash as the movies tab", () => {
  expect(tabFromHash("")).toBe("list");
  expect(tabFromHash("#/movies")).toBe("list");
  expect(hashForTab("list")).toBe("#/movies");
});

it("reads the other tab hashes", () => {
  expect(tabFromHash("#/random")).toBe("random");
  expect(tabFromHash("#/rate")).toBe("rate");
  expect(tabFromHash("#/stats")).toBe("stats");
});

it("keeps a stored overlay when history already holds a place", () => {
  const place = {
    tab: "list" as const,
    overlay: { kind: "card" as const, source: "list" as const, movieId: "Дюна (2021).md" },
  };
  const state = writeState({ seq: 2, depth: 1, place }, null);
  expect(readPlace("#/rate", state)).toEqual(place);
});

it("falls back to the hash when history has no place", () => {
  expect(readPlace("#/rate", null)).toEqual(tabPlace("rate"));
});

it("treats two places as the same only when tab and overlay match", () => {
  const card = {
    tab: "list" as const,
    overlay: { kind: "card" as const, source: "collection" as const, movieId: "a.md" },
  };
  expect(samePlace(card, { ...card, overlay: { ...card.overlay } })).toBe(true);
  expect(samePlace(card, tabPlace("list"))).toBe(false);
});
