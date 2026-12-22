import type { LibraryArchive } from "./archive";
import type { Result } from "./error";

export class ClearLibrary {
  constructor(private readonly archive: LibraryArchive) {}

  async execute(): Promise<Result<void>> {
    // Import refuses an empty set so a mistaken pick cannot wipe the library.
    // This command is the explicit wipe, and settings stay outside the archive.
    return this.archive.replace([]);
  }
}
