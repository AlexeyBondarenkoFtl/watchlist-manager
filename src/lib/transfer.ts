import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

import type { ImportKind, IncomingFile, LibraryDocument } from "$lib/api";
import { csvFromXlsx, xlsxFromRows } from "$lib/xlsx";

export type TransferFile = IncomingFile & {
  bytes: Uint8Array;
};

export async function readTransfer(files: File[]): Promise<TransferFile[]> {
  const documents: TransferFile[] = [];
  for (const file of files) {
    if (isZip(file)) {
      const opened = unzipSync(new Uint8Array(await file.arrayBuffer()));
      for (const [path, bytes] of Object.entries(opened)) {
        const name = entryName(path);
        if (name === null) {
          continue;
        }
        documents.push({ name, text: textOf(name, bytes), bytes });
      }
      continue;
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    documents.push({ name: file.name, text: textOf(file.name, bytes), bytes });
  }
  return documents;
}

export function filesForImport(kind: ImportKind, files: TransferFile[]): IncomingFile[] {
  if (kind !== "table") {
    return files.map((file) => ({ name: file.name, text: file.text }));
  }
  return files.map((file) => {
    if (!isXlsxName(file.name)) {
      return { name: file.name, text: file.text };
    }
    return { name: csvName(file.name), text: csvFromXlsx(file.bytes) };
  });
}

export function saveZip(documents: LibraryDocument[], download = "watchlist.zip"): void {
  const entries: Record<string, Uint8Array> = {};
  for (const document of documents) {
    entries[document.name] = strToU8(document.text);
  }
  saveBytes(zipSync(entries), download, "application/zip");
}

export function saveText(text: string, download: string, type: string): void {
  saveBytes(strToU8(text), download, type);
}

export function saveXlsx(rows: string[][], download = "watchlist.xlsx"): void {
  saveBytes(
    xlsxFromRows(rows),
    download,
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  );
}

export function zipDocuments(entries: { name: string; bytes: Uint8Array }[]): Uint8Array {
  const packed: Record<string, Uint8Array> = {};
  for (const entry of entries) {
    packed[entry.name] = entry.bytes;
  }
  return zipSync(packed);
}

export function saveArchive(entries: { name: string; bytes: Uint8Array }[], download = "watchlist.zip"): void {
  saveBytes(zipDocuments(entries), download, "application/zip");
}

export function textBytes(text: string): Uint8Array {
  return strToU8(text);
}

function saveBytes(bytes: Uint8Array, download: string, type: string): void {
  const body = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(body).set(bytes);
  const url = URL.createObjectURL(new Blob([body], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = download;
  link.click();
  URL.revokeObjectURL(url);
}

function textOf(name: string, bytes: Uint8Array): string {
  if (isXlsxName(name)) {
    return "";
  }
  return strFromU8(bytes);
}

function isZip(file: File): boolean {
  return file.name.toLowerCase().endsWith(".zip") || file.type === "application/zip";
}

function isXlsxName(name: string): boolean {
  return name.toLowerCase().endsWith(".xlsx");
}

function csvName(name: string): string {
  return `${name.slice(0, -5)}.csv`;
}

/** A zip stores paths. The movie id is the file name, and macOS resource forks are not movies. */
function entryName(path: string): string | null {
  if (path.endsWith("/") || path.split("/").includes("__MACOSX")) {
    return null;
  }
  const name = path.split("/").pop() ?? "";
  if (name === "" || name.startsWith("._")) {
    return null;
  }
  return name;
}
