import { expect, it } from "vitest";

import { csvFromXlsx, rowsFromXlsx, xlsxFromRows } from "./xlsx";

it("writes a table to xlsx and reads the same cells back", () => {
  const rows = [
    ["title", "year", "watched", "tags"],
    ["Дюна", "2021", "false", "фантастика"],
    ["Фильм, второй", "2016", "true", 'он сказал "да"'],
  ];
  const packed = xlsxFromRows(rows);
  expect(rowsFromXlsx(packed)).toEqual(rows);
  expect(csvFromXlsx(packed)).toContain("Дюна,2021,false,фантастика");
  expect(csvFromXlsx(packed)).toContain('"Фильм, второй"');
});
