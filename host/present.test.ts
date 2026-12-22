import { expect, it } from "vitest";

import { MovieId, cardFace, rarityShare } from "../domain/index";
import { errorCode, presentMovie } from "./present";

it("maps each domain refusal to its code", () => {
  expect(errorCode({ kind: "empty_title" })).toBe("empty_title");
  expect(errorCode({ kind: "year_out_of_range" })).toBe("year_out_of_range");
  expect(errorCode({ kind: "score_out_of_range" })).toBe("score_out_of_range");
  expect(errorCode({ kind: "movie_not_found" })).toBe("movie_not_found");
  expect(errorCode({ kind: "kinopoisk_key" })).toBe("kinopoisk_key");
  expect(errorCode({ kind: "kinopoisk_quota" })).toBe("kinopoisk_quota");
  expect(errorCode({ kind: "kinopoisk_limit" })).toBe("kinopoisk_limit");
  expect(errorCode({ kind: "kinopoisk_unavailable" })).toBe("kinopoisk_unavailable");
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
  expect(movie.hashRarity).toBe(face.rarity);
  expect(movie.pattern).toBe(face.pattern);
  expect(movie.share).toBeNull();
});

it("uses the hash face when the stored rarity is random", () => {
  const movie = presentMovie({
    id: MovieId.new("Белый.md"),
    title: "Белый",
    year: 2000,
    watched: true,
    tags: ["3/10"],
    rarity: "random",
  });
  const face = cardFace("Белый", 2000);
  expect(movie.rarity).toBe(face.rarity);
  expect(movie.pattern).toBe(face.pattern);
  expect(movie.source).toBe("random");
  expect(movie.stored).toBe("random");
  expect(movie.share).toBe(rarityShare(face.rarity));
});

it("keeps a chosen rarity and ignores the hash band", () => {
  const movie = presentMovie({
    id: MovieId.new("Белый.md"),
    title: "Белый",
    year: 2000,
    watched: false,
    tags: ["3/10"],
    rarity: "secret_rare",
    posterUrl: "https://example.org/cover.jpg",
  });
  expect(movie.posterUrl).toBe("https://example.org/cover.jpg");
  expect(movie.rarity).toBe("secret_rare");
  expect(movie.source).toBe("chosen");
  expect(movie.pattern).toBe(cardFace("Белый", 2000).pattern);
  expect(movie.share).toBeNull();
});

it("hides a stored rarity when the movie has no score", () => {
  const movie = presentMovie({
    id: MovieId.new("Белый.md"),
    title: "Белый",
    year: 2000,
    watched: false,
    tags: ["быт"],
    rarity: "rare",
  });
  expect(movie.rarity).toBeNull();
  expect(movie.source).toBe("plain");
  expect(movie.stored).toBe("rare");
  expect(movie.score).toBeNull();
});
