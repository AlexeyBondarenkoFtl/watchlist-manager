import { ok, type Result } from "./error";

export type LibraryDocument = {
  name: string;
  text: string;
};

export type ImportReport = {
  stored: number;
  skipped: string[];
};

// IndexedDB cannot answer synchronously. Replacing the library waits until every
// stored markdown file has been written.
export interface LibraryArchive {
  replace(documents: LibraryDocument[]): Promise<Result<void>>;
  readAll(): Promise<Result<LibraryDocument[]>>;
}

export class ImportLibrary {
  constructor(private readonly archive: LibraryArchive) {}

  async execute(files: LibraryDocument[]): Promise<Result<ImportReport>> {
    const skipped: string[] = [];
    const kept: LibraryDocument[] = [];
    const seen = new Set<string>();
    for (const file of files) {
      if (!isMovieFileName(file.name) || seen.has(file.name)) {
        skipped.push(file.name);
        continue;
      }
      seen.add(file.name);
      kept.push({ name: file.name, text: file.text });
    }
    if (kept.length === 0) {
      return ok({ stored: 0, skipped });
    }
    const replaced = await this.archive.replace(kept);
    if (!replaced.ok) {
      return replaced;
    }
    return ok({ stored: kept.length, skipped });
  }
}

/** The id is a file name. Reject anything that would leave the library folder. */
function isMovieFileName(name: string): boolean {
  if (
    name.length === 0 ||
    name === "." ||
    name === ".." ||
    name.includes("/") ||
    name.includes("\\") ||
    name.includes("\0")
  ) {
    return false;
  }
  return name.endsWith(".md");
}
