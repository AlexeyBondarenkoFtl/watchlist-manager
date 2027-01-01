import { expect, it } from "vitest";

import { captionFor } from "./posterCaption";

it("names the displayed cover even during a retry", () => {
  expect(captionFor({ phase: "shown", source: "kinopoisk", fanart: "pending" }))
    .toBe("Показана обложка Кинопоиска, повторная загрузка Fanart");
  expect(captionFor({ phase: "shown", source: "fanart", fanart: "shown" })).toBe("Обложка Fanart");
});

it("distinguishes missing URLs from failed requests", () => {
  expect(captionFor({ phase: "none", source: null, fanart: "missing" })).toBe("Обложки нет");
  expect(captionFor({ phase: "failed", source: "kinopoisk", fanart: "failed" }))
    .toBe("Fanart и Кинопоиск не загрузились");
});
