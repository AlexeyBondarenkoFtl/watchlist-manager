import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

export function csvFromXlsx(bytes: Uint8Array): string {
  const rows = rowsFromXlsx(bytes);
  return `${rows.map((row) => row.map(csvCell).join(",")).join("\n")}\n`;
}

export function rowsFromXlsx(bytes: Uint8Array): string[][] {
  const opened = unzipSync(bytes);
  const shared = sharedStrings(opened["xl/sharedStrings.xml"]);
  const sheetName = firstSheet(opened);
  const sheet = opened[sheetName];
  if (sheet === undefined) {
    throw new Error("xlsx");
  }
  return readSheet(strFromU8(sheet), shared);
}

export function xlsxFromRows(rows: string[][]): Uint8Array {
  const shared: string[] = [];
  const indexOf = new Map<string, number>();
  const sheetRows: string[] = [];
  rows.forEach((row, rowIndex) => {
    const cells = row.map((value, columnIndex) => {
      const key = value;
      let sharedIndex = indexOf.get(key);
      if (sharedIndex === undefined) {
        sharedIndex = shared.length;
        shared.push(key);
        indexOf.set(key, sharedIndex);
      }
      return `<c r="${cellRef(columnIndex, rowIndex)}" t="s"><v>${sharedIndex}</v></c>`;
    });
    sheetRows.push(`<row r="${rowIndex + 1}">${cells.join("")}</row>`);
  });
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(contentTypes()),
    "_rels/.rels": strToU8(rootRels()),
    "xl/workbook.xml": strToU8(workbook()),
    "xl/_rels/workbook.xml.rels": strToU8(workbookRels()),
    "xl/sharedStrings.xml": strToU8(sharedXml(shared)),
    "xl/worksheets/sheet1.xml": strToU8(sheetXml(sheetRows.join(""))),
  };
  return zipSync(files);
}

function firstSheet(opened: Record<string, Uint8Array>): string {
  if (opened["xl/worksheets/sheet1.xml"] !== undefined) {
    return "xl/worksheets/sheet1.xml";
  }
  const found = Object.keys(opened).find((name) => name.startsWith("xl/worksheets/sheet") && name.endsWith(".xml"));
  if (found === undefined) {
    throw new Error("xlsx");
  }
  return found;
}

function sharedStrings(bytes: Uint8Array | undefined): string[] {
  if (bytes === undefined) {
    return [];
  }
  const xml = strFromU8(bytes);
  const strings: string[] = [];
  const items = xml.match(/<si\b[\s\S]*?<\/si>/gu) ?? [];
  for (const item of items) {
    const texts = [...item.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/gu)].map((match) => decodeXml(match[1] ?? ""));
    strings.push(texts.join(""));
  }
  return strings;
}

function readSheet(xml: string, shared: string[]): string[][] {
  const rows: string[][] = [];
  const rowMatches = xml.match(/<row\b[\s\S]*?<\/row>/gu) ?? [];
  for (const rowXml of rowMatches) {
    const cells: string[] = [];
    const cellMatches = rowXml.match(/<c\b[\s\S]*?(?:\/>|<\/c>)/gu) ?? [];
    for (const cellXml of cellMatches) {
      const ref = /r="([A-Z]+)(\d+)"/u.exec(cellXml);
      const column = ref === null ? cells.length : columnIndex(ref[1] ?? "A");
      while (cells.length < column) {
        cells.push("");
      }
      cells[column] = cellValue(cellXml, shared);
    }
    rows.push(cells);
  }
  return rows;
}

function cellValue(cellXml: string, shared: string[]): string {
  const type = /\bt="([^"]+)"/u.exec(cellXml)?.[1] ?? "";
  if (type === "inlineStr") {
    const texts = [...cellXml.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/gu)].map((match) => decodeXml(match[1] ?? ""));
    return texts.join("");
  }
  const raw = /<v\b[^>]*>([\s\S]*?)<\/v>/u.exec(cellXml)?.[1] ?? "";
  const value = decodeXml(raw);
  if (type === "s") {
    return shared[Number(value)] ?? "";
  }
  if (type === "b") {
    return value === "1" ? "true" : "false";
  }
  return value;
}

function columnIndex(letters: string): number {
  let index = 0;
  for (const character of letters) {
    index = index * 26 + (character.charCodeAt(0) - 64);
  }
  return index - 1;
}

function cellRef(column: number, row: number): string {
  let index = column + 1;
  let letters = "";
  while (index > 0) {
    const rest = (index - 1) % 26;
    letters = String.fromCharCode(65 + rest) + letters;
    index = Math.floor((index - 1) / 26);
  }
  return `${letters}${row + 1}`;
}

function csvCell(value: string): string {
  if (/[",\n;]/u.test(value)) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}

function decodeXml(value: string): string {
  return value
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&amp;", "&");
}

function xml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function contentTypes(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>
</Types>`;
}

function rootRels(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;
}

function workbook(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="Фильмы" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;
}

function workbookRels(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>
</Relationships>`;
}

function sharedXml(strings: string[]): string {
  const items = strings.map((value) => `<si><t xml:space="preserve">${xml(value)}</t></si>`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${strings.length}" uniqueCount="${strings.length}">${items}</sst>`;
}

function sheetXml(rows: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`;
}
