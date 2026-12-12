import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

import type { LibraryDocument } from "$lib/api";

export async function readTransfer(files: File[]): Promise<LibraryDocument[]> {
  const documents: LibraryDocument[] = [];
  for (const file of files) {
    if (isZip(file)) {
      const opened = unzipSync(new Uint8Array(await file.arrayBuffer()));
      for (const [path, bytes] of Object.entries(opened)) {
        const name = entryName(path);
        if (name === null) {
          continue;
        }
        documents.push({ name, text: strFromU8(bytes) });
      }
      continue;
    }
    documents.push({ name: file.name, text: await file.text() });
  }
  return documents;
}

export function saveZip(documents: LibraryDocument[]): void {
  const entries: Record<string, Uint8Array> = {};
  for (const document of documents) {
    entries[document.name] = strToU8(document.text);
  }
  const zipped = zipSync(entries);
  const body = new ArrayBuffer(zipped.byteLength);
  new Uint8Array(body).set(zipped);
  const url = URL.createObjectURL(new Blob([body], { type: "application/zip" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "watchlist.zip";
  link.click();
  URL.revokeObjectURL(url);
}

function isZip(file: File): boolean {
  return file.name.toLowerCase().endsWith(".zip") || file.type === "application/zip";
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
