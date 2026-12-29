import { expect, it } from "vitest";

import { MovieId, cardFace } from "../domain/index";
import { errorCode, presentList, presentMovie } from "./present";

it("maps each domain refusal to its code", () => {
  expect(errorCode({ kind: "empty_title" })).toBe("empty_title");
  expect(errorCode({ kind: "year_out_of_range" })).toBe("year_out_of_range");
  expect(errorCode({ kind: "score_out_of_range" })).toBe("score_out_of_range");
  expect(errorCode({ kind: "movie_not_found" })).toBe("movie_not_found");
  expect(errorCode({ kind: "kinopoisk_key" })).toBe("kinopoisk_key");
  expect(errorCode({ kind: "kinopoisk_quota" })).toBe("kinopoisk_quota");
  expect(errorCode({ kind: "kinopoisk_limit" })).toBe("kinopoisk_limit");
  expect(errorCode({ kind: "kinopoisk_unavailable" })).toBe("kinopoisk_unavailable");
  expect(errorCode({ kind: "fanart_key" })).toBe("fanart_key");
  expect(errorCode({ kind: "fanart_limit" })).toBe("fanart_limit");
  expect(errorCode({ kind: "fanart_unavailable" })).toBe("fanart_unavailable");
  expect(errorCode({ kind: "dropbox_auth" })).toBe("dropbox_auth");
  expect(errorCode({ kind: "dropbox_unavailable" })).toBe("dropbox_unavailable");
  expect(errorCode({ kind: "io" })).toBe("io");
});

it("leaves a scored movie plain until a rarity is stored", () => {
  const movie = presentMovie({
    id: MovieId.new("Белый.md"),
    title: "Белый",
    year: 2000,
    watched: true,
    tags: ["3/10"],
    rarity: null,
  });
  const face = cardFace("Белый", 2000);
  expect(movie.id).toBe("Белый.md");
  expect(movie.rarity).toBeNull();
  expect(movie.source).toBe("plain");
  expect(movie.stored).toBeNull();
  expect(movie.score).toBe(3);
  expect(movie.pattern).toBe(face.pattern);
});

it("treats a leftover random rarity as a plain card", () => {
  const movie = presentMovie({
    id: MovieId.new("Белый.md"),
    title: "Белый",
    year: 2000,
    watched: true,
    tags: ["3/10"],
    rarity: "random",
  });
  const face = cardFace("Белый", 2000);
  expect(movie.rarity).toBeNull();
  expect(movie.pattern).toBe(face.pattern);
  expect(movie.source).toBe("plain");
  expect(movie.stored).toBe("random");
});

it("keeps a chosen rarity and ignores the hash", () => {
  const movie = presentMovie({
    id: MovieId.new("Белый.md"),
    title: "Белый",
    year: 2000,
    watched: false,
    tags: ["3/10"],
    rarity: "secret_rare",
    posterUrl: "https://example.org/cover.jpg",
    imdbId: "tt0137523",
    kinopoiskUrl: "https://www.kinopoisk.ru/film/301/",
    alternativePosterUrl: "https://assets.fanart.tv/fanart/movies/550/movieposter/fight-club.jpg",
  });
  expect(movie.posterUrl).toBe("https://example.org/cover.jpg");
  expect(movie.imdbId).toBe("tt0137523");
  expect(movie.kinopoiskUrl).toBe("https://www.kinopoisk.ru/film/301/");
  expect(movie.alternativePosterUrl).toBe(
    "https://assets.fanart.tv/fanart/movies/550/movieposter/fight-club.jpg",
  );
  expect(movie.rarity).toBe("secret_rare");
  expect(movie.source).toBe("chosen");
  expect(movie.pattern).toBe(cardFace("Белый", 2000).pattern);
});

it("maps catalog counts and tags to the list body", () => {
  const movie = presentMovie({
    id: MovieId.new("Белый.md"),
    title: "Белый",
    year: 2000,
    watched: true,
    tags: ["3/10"],
    rarity: null,
  });
  expect(
    presentList({
      movies: [
        {
          id: MovieId.new("Белый.md"),
          title: "Белый",
          year: 2000,
          watched: true,
          tags: ["3/10"],
          rarity: null,
        },
      ],
      warnings: ["битый.md: нет шапки"],
      total: 4,
      watchedCount: 2,
      catalogTags: ["быт", "3/10"],
    }),
  ).toEqual({
    movies: [movie],
    warnings: ["битый.md: нет шапки"],
    total: 4,
    watched_count: 2,
    catalog_tags: ["быт", "3/10"],
  });
});

it("shows a stored rarity when the movie has no score", () => {
  const movie = presentMovie({
    id: MovieId.new("Белый.md"),
    title: "Белый",
    year: 2000,
    watched: false,
    tags: ["быт"],
    rarity: "rare",
  });
  expect(movie.rarity).toBe("rare");
  expect(movie.source).toBe("chosen");
  expect(movie.stored).toBe("rare");
  expect(movie.score).toBeNull();
});
