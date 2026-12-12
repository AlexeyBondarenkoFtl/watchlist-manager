import { expect, it } from "vitest";

import { MovieId, cardFace, rarityShare } from "../domain/index";
import { errorCode, presentMovie } from "./present";

it("maps each domain refusal to its code", () => {
  expect(errorCode({ kind: "empty_title" })).toBe("empty_title");
  expect(errorCode({ kind: "year_out_of_range" })).toBe("year_out_of_range");
  expect(errorCode({ kind: "movie_not_found" })).toBe("movie_not_found");
  expect(errorCode({ kind: "io" })).toBe("io");
});

it("puts the card face on the movie the page sees", () => {
  const movie = presentMovie({
    id: MovieId.new("Белый.md"),
    title: "Белый",
    year: 2000,
    watched: true,
    tags: ["3/10"],
  });
  const face = cardFace("Белый", 2000);
  expect(movie.id).toBe("Белый.md");
  expect(movie.rarity).toBe(face.rarity);
  expect(movie.pattern).toBe(face.pattern);
  expect(movie.share).toBe(rarityShare(face.rarity));
});
