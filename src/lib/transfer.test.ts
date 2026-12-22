import { strToU8, zipSync } from "fflate";
import { expect, it } from "vitest";

import { filesForImport, readTransfer, zipDocuments } from "./transfer";
import { xlsxFromRows } from "./xlsx";

it("unpacks a zip of markdown files and keeps the movie names", async () => {
  const packed = zipSync({
    "Папка/Дюна.md": strToU8("---\ntitle: Дюна\n---\n"),
    "__MACOSX/._Дюна.md": strToU8("no"),
  });
  const files = await readTransfer([new File([copyBytes(packed)], "films.zip", { type: "application/zip" })]);
  expect(files.map((file) => file.name)).toEqual(["Дюна.md"]);
  expect(files[0]?.text).toContain("title: Дюна");
});

it("turns an xlsx table into csv before import", async () => {
  const packed = xlsxFromRows([
    ["title", "year"],
    ["Дюна", "2021"],
  ]);
  const files = await readTransfer([
    new File([copyBytes(packed)], "films.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  ]);
  expect(filesForImport("table", files)).toEqual([
    { name: "films.csv", text: "title,year\nДюна,2021\n" },
  ]);
});

function copyBytes(bytes: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return copy;
}

it("packs exported files into a zip archive", () => {
  const packed = zipDocuments([
    { name: "watchlist.md", bytes: strToU8("- Дюна (2021)\n") },
    { name: "watchlist.csv", bytes: strToU8("title\nДюна\n") },
  ]);
  expect(packed.byteLength).toBeGreaterThan(0);
});
