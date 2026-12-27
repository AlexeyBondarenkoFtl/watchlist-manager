import { expect, it } from "vitest";

import { renderMovie } from "./markdown";
import { MovieId } from "../domain/movie";
import { readIncoming } from "./incoming";
import { parseMovieList, renderMovieList } from "./listFile";
import { writeOutgoing } from "./outgoing";
import { parseCsv, parseMovieTable, renderMovieTable } from "./tableFile";
import type { LibraryDocument } from "../domain/archive";

const dune = movieDoc("Дюна.md", "Дюна", 2021, false, ["фантастика"]);
const arrival = movieDoc("Прибытие.md", "Прибытие", 2016, true, ["драма", "8/10"]);

it("reads a markdown list and keeps watched films, tags and years", () => {
  const parsed = parseMovieList(`# Фильмы

- Дюна (2021)
  просмотрен: нет
  теги: фантастика
- Прибытие (2016)
  просмотрен: да
  теги: драма, 8/10
`);
  expect(parsed.errors).toEqual([]);
  expect(parsed.movies).toEqual([
    { title: "Дюна", year: 2021, watched: false, tags: ["фантастика"], rarity: null },
    { title: "Прибытие", year: 2016, watched: true, tags: ["драма", "8/10"], rarity: null },
  ]);
});

it("reports a broken list line and still keeps the readable films", () => {
  const parsed = parseMovieList(`- Дюна (2021)
это не пункт
- Прибытие (2016)
`);
  expect(parsed.movies.map((movie) => movie.title)).toEqual(["Дюна", "Прибытие"]);
  expect(parsed.errors).toEqual(["строка 2: это не пункт — непонятная строка"]);
});

it("names the broken table row in the error", () => {
  const parsed = parseMovieTable(`title,year,watched
Дюна,2021,false
Прибытие,abc,true
`);
  expect(parsed.movies.map((movie) => movie.title)).toEqual(["Дюна"]);
  expect(parsed.errors).toEqual(["строка 3: Прибытие, abc, true — год не число"]);
});

it("reads a csv table with russian headers and a semicolon", () => {
  const parsed = parseMovieTable(`название;год;просмотрен;теги
Дюна;2021;нет;фантастика
Прибытие;2016;да;"драма, 8/10"
`);
  expect(parsed.errors).toEqual([]);
  expect(parsed.movies.map((movie) => movie.title)).toEqual(["Дюна", "Прибытие"]);
  expect(parsed.movies[1]?.tags).toEqual(["драма", "8/10"]);
  expect(parsed.movies[1]?.watched).toBe(true);
});

it("keeps quoted commas and escaped quotes in csv", () => {
  expect(parseCsv(`title,tags\n"Фильм, второй","он сказал ""да"""\n`)).toEqual([
    ["title", "tags"],
    ["Фильм, второй", 'он сказал "да"'],
  ]);
});

it("turns a pasted list into markdown documents and counts failures", () => {
  const preview = readIncoming(
    "list",
    [],
    `- Дюна (2021)
  теги: фантастика
это не пункт
- Прибытие (2016)
`,
  );
  expect(preview.imported).toBe(2);
  expect(preview.failed).toBe(1);
  expect(preview.errors[0]).toContain("непонятная строка");
  expect(preview.documents.map((document) => document.name)).toEqual(["Дюна.md", "Прибытие.md"]);
  expect(preview.documents[0]?.text).toContain("title: Дюна");
});

it("reads a folder of markdown files and skips a broken note", () => {
  const preview = readIncoming(
    "folder",
    [
      { name: "Дюна.md", text: dune.text },
      { name: "битый.md", text: "нет шапки" },
      { name: "readme.txt", text: "skip" },
    ],
    "",
  );
  expect(preview.imported).toBe(1);
  expect(preview.failed).toBe(2);
  expect(preview.documents).toEqual([{ name: "Дюна.md", text: dune.text }]);
  expect(preview.errors).toEqual(["битый.md: no frontmatter", "readme.txt: не Markdown"]);
});

it("reads one csv file as a table import", () => {
  const preview = readIncoming(
    "table",
    [{ name: "films.csv", text: "title,year,watched\nДюна,2021,false\n" }],
    "",
  );
  expect(preview.imported).toBe(1);
  expect(preview.documents[0]?.name).toBe("Дюна.md");
});

it("round-trips a folder export through the same markdown texts", () => {
  const exported = writeOutgoing("folder", [dune, arrival]);
  const preview = readIncoming("folder", exported.documents, "");
  expect(preview.documents).toEqual([dune, arrival]);
  expect(preview.failed).toBe(0);
});

it("round-trips a list export back into the same movies", () => {
  const exported = writeOutgoing("list", [dune, arrival]);
  const preview = readIncoming("list", [], exported.text);
  expect(preview.failed).toBe(0);
  expect(titles(preview.documents)).toEqual(["Дюна", "Прибытие"]);
  expect(preview.documents[1]?.text).toContain("watched: true");
  expect(preview.documents[1]?.text).toContain("8/10");
});

it("round-trips a table export back into the same movies", () => {
  const exported = writeOutgoing("table", [dune, arrival]);
  expect(exported.rows[0]).toEqual(["title", "year", "watched", "tags", "posterUrl", "imdbId", "kinopoiskUrl", "alternativePosterUrl", "rarity"]);
  const preview = readIncoming("table", [{ name: "watchlist.csv", text: exported.text }], "");
  expect(preview.failed).toBe(0);
  expect(titles(preview.documents)).toEqual(["Дюна", "Прибытие"]);
  const again = parseMovieTable(renderMovieTable(parseMovieList(renderMovieList([
    { title: "Дюна", year: 2021, watched: false, tags: ["фантастика"], rarity: null },
  ])).movies));
  expect(again.movies[0]?.title).toBe("Дюна");
});

it("asks for one list file and one table", () => {
  expect(readIncoming("list", [{ name: "a.md", text: "- A" }, { name: "b.md", text: "- B" }], "").errors).toEqual([
    "нужен один md файл",
  ]);
  expect(
    readIncoming(
      "table",
      [
        { name: "a.csv", text: "title\nA\n" },
        { name: "b.csv", text: "title\nB\n" },
      ],
      "",
    ).errors,
  ).toEqual(["нужна одна таблица"]);
});

function movieDoc(
  name: string,
  title: string,
  year: number,
  watched: boolean,
  tags: string[],
): LibraryDocument {
  return {
    name,
    text: renderMovie({
      id: MovieId.new(name),
      title,
      year,
      watched,
      tags,
      rarity: null,
    }),
  };
}

function titles(documents: LibraryDocument[]): string[] {
  return documents.map((document) => document.name.replace(/\.md$/u, ""));
}
