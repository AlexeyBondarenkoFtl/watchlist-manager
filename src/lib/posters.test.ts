import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { createPosters, posterRequest } from "./posters";

const movie = {
  id: "film.md",
  posterUrl: "https://example.org/kp.jpg",
  alternativePosterUrl: "https://example.org/fanart.jpg",
};
const input = posterRequest(movie, true, 1);
const images: TestImage[] = [];

class TestImage {
  src = "";
  referrerPolicy = "";
  complete = false;
  naturalWidth = 100;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  decode = vi.fn(async () => {});

  constructor() {
    images.push(this);
  }

  removeAttribute() {
    this.src = "";
  }
}

function setup() {
  const settings = { ready: true, enabled: true, generation: 1 };
  const posters = createPosters({}, () => settings);
  return { ...posters, settings };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("Image", TestImage);
  images.length = 0;
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("keeps the grid and dialog on the same fallback and publishes the retry after the flight", async () => {
  const { views, watch, freeze } = setup();
  const grid = watch(input);
  expect(images[0]).toMatchObject({ src: input.fanart, referrerPolicy: "no-referrer" });
  images[0].onerror!();
  images[1].onload!();
  await vi.advanceTimersByTimeAsync(0);
  const dialog = watch(input);
  expect(images).toHaveLength(2);
  expect(views[input.key]).toMatchObject({ src: input.kinopoisk, fanart: "failed" });
  await vi.advanceTimersByTimeAsync(30000);
  expect(images).toHaveLength(3);
  expect(views[input.key]).toMatchObject({ src: input.kinopoisk, fanart: "pending" });
  const landed = freeze(input.key);
  images[2].onload!();
  await vi.advanceTimersByTimeAsync(0);
  expect(views[input.key].src).toBe(input.kinopoisk);
  landed!();
  dialog();
  expect(views[input.key]).toMatchObject({ src: input.fanart, fanart: "shown" });
  grid();
  watch(input);
  expect(images).toHaveLength(3);
});

it("times out both downloads and does not repeat a failed retry forever", async () => {
  const { views, watch } = setup();
  watch(input);
  await vi.advanceTimersByTimeAsync(8000);
  expect(images[1].src).toBe(input.kinopoisk);
  await vi.advanceTimersByTimeAsync(8000);
  expect(views[input.key]).toMatchObject({ phase: "failed", source: "kinopoisk", fanart: "failed" });
  await vi.advanceTimersByTimeAsync(120000);
  expect(images).toHaveLength(3);
  expect(views[input.key]).toMatchObject({ phase: "failed", source: "kinopoisk", fanart: "failed" });
  expect(vi.getTimerCount()).toBe(0);
});

it("shares the previous frame with a dialog opened during a source change", async () => {
  const { views, watch } = setup();
  watch(input, movie.posterUrl);
  const close = watch(input);
  expect(views[input.key].src).toBe(movie.posterUrl);
  expect(images).toHaveLength(1);
  images[0].onload!();
  await vi.advanceTimersByTimeAsync(0);
  close();
  expect(views[input.key].src).toBe(movie.alternativePosterUrl);
});

it("resumes an interrupted fallback and retry instead of starting over on each scroll", async () => {
  const { views, watch } = setup();
  const hide = watch(input);
  images[0].onerror!();
  hide();
  const hideAgain = watch(input);
  expect(images[2].src).toBe(input.kinopoisk);
  images[2].onload!();
  await vi.advanceTimersByTimeAsync(30000);
  hideAgain();
  expect(views[input.key]).toMatchObject({ src: input.kinopoisk, fanart: "failed" });
  watch(input);
  await vi.advanceTimersByTimeAsync(0);
  images[4].onload!();
  await vi.advanceTimersByTimeAsync(0);
  expect(views[input.key].src).toBe(input.fanart);
});

it("defers a retry while hidden and retains the working image when it fails", async () => {
  const { views, watch } = setup();
  const hide = watch(input);
  images[0].onerror!();
  images[1].onload!();
  await vi.advanceTimersByTimeAsync(0);
  hide();
  await vi.advanceTimersByTimeAsync(60000);
  expect(images).toHaveLength(2);
  watch(input);
  await vi.advanceTimersByTimeAsync(0);
  images[2].onerror!();
  expect(views[input.key]).toMatchObject({ src: input.kinopoisk, phase: "shown", fanart: "failed" });
  expect(vi.getTimerCount()).toBe(0);
});

it("shares a pending URL until the last consumer leaves and ignores stale decodes", async () => {
  const { views, watch } = setup();
  const other = posterRequest({ ...movie, id: "other.md" }, true, 1);
  const first = watch(input);
  const second = watch(other);
  expect(images).toHaveLength(1);
  first();
  expect(images[0].src).toBe(input.fanart);
  images[0].onload!();
  second();
  expect(images[0].src).toBe("");
  watch(input);
  await vi.advanceTimersByTimeAsync(0);
  expect(views[input.key].phase).toBe("loading");
  expect(views[other.key]).toBeUndefined();
});

it("waits for the setting and isolates preference, URL and library changes", () => {
  const { settings, request, watch } = setup();
  settings.ready = false;
  expect(request(movie)).toBeNull();
  settings.ready = true;
  const stop = watch(request(movie)!);
  settings.enabled = false;
  stop();
  const kp = request(movie)!;
  watch(kp);
  expect(images[1].src).toBe(input.kinopoisk);
  expect(kp.key).not.toBe(input.key);
  expect(request({ ...movie, posterUrl: undefined })?.key).not.toBe(kp.key);
  settings.generation++;
  expect(request(movie)?.key).not.toBe(kp.key);
});

it("ignores invalid URLs and does not load the same fallback twice", () => {
  const { views, watch } = setup();
  const empty = posterRequest({ id: "empty", posterUrl: "file:///cover" }, true, 1);
  watch(empty);
  expect(views[empty.key].phase).toBe("none");
  const same = posterRequest({ ...movie, posterUrl: movie.alternativePosterUrl }, true, 1);
  watch(same);
  images[0].onerror!();
  expect(views[same.key].phase).toBe("failed");
  expect(images).toHaveLength(1);
});

it("decodes an already cached poster without waiting for another load event", async () => {
  vi.stubGlobal("Image", class extends TestImage {
    complete = true;
  });
  const { views, watch } = setup();
  watch(input);
  await vi.advanceTimersByTimeAsync(0);
  expect(views[input.key].src).toBe(input.fanart);
  expect(images[0].decode).toHaveBeenCalledOnce();
});
