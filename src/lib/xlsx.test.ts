import { expect, it } from "vitest";

import { csvFromXlsx, xlsxFromRows } from "./xlsx";

it("writes a table to xlsx and reads the same cells back", () => {
  const rows = [
    ["title", "year", "watched", "tags"],
    ["Дюна", "2021", "false", "фантастика"],
    ["Фильм, второй", "2016", "true", 'он сказал "да"'],
  ];
  const packed = xlsxFromRows(rows);
  expect(csvFromXlsx(packed)).toBe(
    'title,year,watched,tags\nДюна,2021,false,фантастика\n"Фильм, второй",2016,true,"он сказал ""да"""\n',
  );
});
