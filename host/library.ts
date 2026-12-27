import {
  readIncoming,
  type ImportKind,
  type ImportPreview,
  type ImportProgress,
  type IncomingFile,
} from "../data/incoming";
import { Fanart } from "../data/fanart";
import { Kinopoisk } from "../data/kinopoisk";
import { writeOutgoing, type ExportKind, type ExportPayload } from "../data/outgoing";
import {
  SyncedMovieRepository,
  type ConflictChoice,
  type DropboxLink,
  type LibraryChoice,
  type SyncReport,
} from "../data/syncedLibrary";
import {
  AddMovie,
  ClearLibrary,
  ClearRating,
  DeleteMovie,
  FillMissingAlternativePosters,
  FillMissingImdbIds,
  FillMissingKinopoiskUrls,
  FillMissingMovieData,
  FillMissingPosters,
  ImportLibrary,
  ListMovies,
  PickRandomMovie,
  RateMovie,
  ReviseMovie,
  SetRarity,
  SetWatched,
  err,
  ok,
  type ImportReport,
  type IndexPicker,
  type LibraryDocument,
  type MovieRevision,
  type MovieSearch,
  type MovieSuggestion,
  type NewMovie,
  type PosterProgress,
  type Rarity,
  type RarityFilter,
  type Result,
  type SortKey,
  type StoredRarity,
  type AlternativePosterLookup,
  type FanartSettings,
  type ImdbLookup,
  type KinopoiskUrlLookup,
  type MovieDataLookup,
  type KinopoiskSettings,
} from "../domain/index";
import {
  errorCode,
  movieId,
  presentList,
  presentMovie,
  type MovieBody,
  type MovieListBody,
} from "./present";

export type Answer<T> = { ok: true; value: T } | { ok: false; code: string };

function coded<T>(result: Result<T>): Answer<T> {
  if (!result.ok) {
    return { ok: false, code: errorCode(result.error) };
  }
  return result;
}

class RandPicker implements IndexPicker {
  pick(len: number): number | null {
    if (len === 0) {
      return null;
    }
    return Math.floor(Math.random() * len);
  }
}

const repository = new SyncedMovieRepository();
const random = new RandPicker();
const settings: KinopoiskSettings = repository;
const fanartSettings: FanartSettings = repository;

export type KinopoiskStatus = "off" | "connected" | "invalid";
export type FanartStatus = {
  status: KinopoiskStatus;
  alternativePosters: boolean;
};
export type { ConflictChoice, DropboxLink, LibraryChoice, MovieSuggestion, PosterProgress, SyncReport };

export async function dropboxStatus(): Promise<Answer<DropboxLink>> {
  return coded(await repository.status());
}

export async function beginDropboxConnect(origin: string): Promise<Answer<string>> {
  return coded(await repository.beginConnect(origin));
}

export async function finishDropboxConnect(search: string): Promise<Answer<DropboxLink>> {
  return coded(await repository.finishConnect(search));
}

export async function disconnectDropbox(): Promise<Answer<void>> {
  return coded(await repository.disconnect());
}

export async function syncDropbox(): Promise<Answer<SyncReport>> {
  return coded(await repository.sync());
}

export async function chooseDropboxLibrary(choice: LibraryChoice): Promise<Answer<SyncReport>> {
  return coded(await repository.chooseLibrary(choice));
}

export async function resolveDropboxConflict(
  name: string,
  choice: ConflictChoice,
): Promise<Answer<SyncReport>> {
  return coded(await repository.resolveConflict(name, choice));
}

export function watchDropbox(onChange: (report: SyncReport) => void): () => void {
  return repository.watch(onChange);
}

export function watchDropboxStatus(onStatus: () => void): () => void {
  return repository.watchStatus(onStatus);
}

export async function kinopoiskStatus(): Promise<Answer<KinopoiskStatus>> {
  const access = await settings.readAccess();
  if (!access.ok) {
    return coded(access);
  }
  return { ok: true, value: access.value === null ? "off" : access.value.valid ? "connected" : "invalid" };
}

export async function saveKinopoiskKey(key: string | null): Promise<Answer<void>> {
  if (key === null) {
    return coded(await settings.saveAccess(null));
  }
  const checked = await new Kinopoisk(key).validate();
  if (!checked.ok) {
    return coded(checked);
  }
  return coded(await settings.saveAccess({ key, valid: true }));
}

async function kinopoiskSearch(signal?: AbortSignal): Promise<Result<MovieSearch>> {
  const access = await settings.readAccess();
  if (!access.ok) {
    return access;
  }
  if (!access.value?.valid) {
    return err({ kind: "kinopoisk_key" });
  }
  const key = access.value.key;
  const kinopoisk = new Kinopoisk(key, signal);
  return ok<MovieSearch>({
    async search(title, year) {
      const found = await kinopoisk.search(title, year);
      if (!found.ok && found.error.kind === "kinopoisk_key") {
        const saved = await settings.saveAccess({ key, valid: false });
        if (!saved.ok) {
          return saved;
        }
      }
      return found;
    },
  });
}

export async function searchKinopoisk(
  title: string,
  year: number | null,
  signal: AbortSignal,
): Promise<Answer<MovieSuggestion[]>> {
  const search = await kinopoiskSearch(signal);
  if (!search.ok) {
    return coded(search);
  }
  return coded(await search.value.search(title, year));
}

export async function fillMissingPosters(
  progress: (report: PosterProgress) => void,
  signal?: AbortSignal,
): Promise<Answer<PosterProgress>> {
  const search = await kinopoiskSearch(signal);
  if (!search.ok) {
    return coded(search);
  }
  return coded(await new FillMissingPosters(repository, search.value).execute(progress, signal));
}

export async function fillMissingMovieData(
  progress: (report: PosterProgress) => void,
  signal?: AbortSignal,
): Promise<Answer<PosterProgress>> {
  const lookup = await kinopoiskDataLookup(signal);
  if (!lookup.ok) {
    return coded(lookup);
  }
  return coded(await new FillMissingMovieData(repository, lookup.value).execute(progress, signal));
}

export async function fanartStatus(): Promise<Answer<FanartStatus>> {
  const access = await fanartSettings.readFanart();
  if (!access.ok) {
    return coded(access);
  }
  const value = access.value;
  const status: KinopoiskStatus =
    value === null || value.key === "" ? "off" : value.valid ? "connected" : "invalid";
  return { ok: true, value: { status, alternativePosters: value?.alternativePosters === true } };
}

export async function saveFanartKey(key: string | null): Promise<Answer<void>> {
  const current = await fanartSettings.readFanart();
  if (!current.ok) {
    return coded(current);
  }
  const alternativePosters = current.value?.alternativePosters === true;
  if (key === null) {
    return coded(
      await fanartSettings.saveFanart(
        alternativePosters ? { key: "", valid: false, alternativePosters: true } : null,
      ),
    );
  }
  const kinopoisk = await settings.readAccess();
  if (!kinopoisk.ok) {
    return coded(kinopoisk);
  }
  if (!kinopoisk.value?.valid) {
    return { ok: false, code: "fanart_needs_kinopoisk" };
  }
  const checked = await new Fanart(key).validate();
  if (!checked.ok) {
    return coded(checked);
  }
  return coded(await fanartSettings.saveFanart({ key, valid: true, alternativePosters }));
}

export async function saveAlternativePosters(alternativePosters: boolean): Promise<Answer<void>> {
  const current = await fanartSettings.readFanart();
  if (!current.ok) {
    return coded(current);
  }
  const key = current.value?.key ?? "";
  const valid = current.value?.valid === true;
  if (key === "" && !alternativePosters) {
    return coded(await fanartSettings.saveFanart(null));
  }
  return coded(await fanartSettings.saveFanart({ key, valid, alternativePosters }));
}

async function kinopoiskLookup(signal?: AbortSignal): Promise<Result<ImdbLookup>> {
  const access = await settings.readAccess();
  if (!access.ok) {
    return access;
  }
  if (!access.value?.valid) {
    return err({ kind: "kinopoisk_key" });
  }
  const key = access.value.key;
  const kinopoisk = new Kinopoisk(key, signal);
  return ok<ImdbLookup>({
    async findImdbId(title, year) {
      const found = await kinopoisk.findImdbId(title, year);
      if (!found.ok && found.error.kind === "kinopoisk_key") {
        const saved = await settings.saveAccess({ key, valid: false });
        if (!saved.ok) {
          return saved;
        }
      }
      return found;
    },
  });
}

async function kinopoiskDataLookup(signal?: AbortSignal): Promise<Result<MovieDataLookup>> {
  const access = await settings.readAccess();
  if (!access.ok) {
    return access;
  }
  if (!access.value?.valid) {
    return err({ kind: "kinopoisk_key" });
  }
  const key = access.value.key;
  const kinopoisk = new Kinopoisk(key, signal);
  return ok<MovieDataLookup>({
    async findMovieData(title, year, kinopoiskUrl) {
      const found = await kinopoisk.findMovieData(title, year, kinopoiskUrl);
      if (!found.ok && found.error.kind === "kinopoisk_key") {
        const saved = await settings.saveAccess({ key, valid: false });
        if (!saved.ok) {
          return saved;
        }
      }
      return found;
    },
  });
}

async function kinopoiskUrlLookup(signal?: AbortSignal): Promise<Result<KinopoiskUrlLookup>> {
  const access = await settings.readAccess();
  if (!access.ok) {
    return access;
  }
  if (!access.value?.valid) {
    return err({ kind: "kinopoisk_key" });
  }
  const key = access.value.key;
  const kinopoisk = new Kinopoisk(key, signal);
  return ok<KinopoiskUrlLookup>({
    async findKinopoiskUrl(title, year) {
      const found = await kinopoisk.findKinopoiskUrl(title, year);
      if (!found.ok && found.error.kind === "kinopoisk_key") {
        const saved = await settings.saveAccess({ key, valid: false });
        if (!saved.ok) {
          return saved;
        }
      }
      return found;
    },
  });
}

async function fanartLookup(signal?: AbortSignal): Promise<Result<AlternativePosterLookup>> {
  const kinopoisk = await settings.readAccess();
  if (!kinopoisk.ok) {
    return kinopoisk;
  }
  if (!kinopoisk.value?.valid) {
    return err({ kind: "kinopoisk_key" });
  }
  const access = await fanartSettings.readFanart();
  if (!access.ok) {
    return access;
  }
  if (!access.value?.valid || access.value.key === "") {
    return err({ kind: "fanart_key" });
  }
  const key = access.value.key;
  const fanart = new Fanart(key, signal);
  return ok<AlternativePosterLookup>({
    async posterFor(imdbId) {
      const found = await fanart.posterFor(imdbId);
      if (!found.ok && found.error.kind === "fanart_key") {
        const saved = await fanartSettings.saveFanart({
          key,
          valid: false,
          alternativePosters: access.value?.alternativePosters === true,
        });
        if (!saved.ok) {
          return saved;
        }
      }
      return found;
    },
  });
}

export async function fillMissingImdbIds(
  progress: (report: PosterProgress) => void,
  signal?: AbortSignal,
): Promise<Answer<PosterProgress>> {
  const lookup = await kinopoiskLookup(signal);
  if (!lookup.ok) {
    return coded(lookup);
  }
  return coded(await new FillMissingImdbIds(repository, lookup.value).execute(progress, signal));
}

export async function fillMissingKinopoiskUrls(
  progress: (report: PosterProgress) => void,
  signal?: AbortSignal,
): Promise<Answer<PosterProgress>> {
  const lookup = await kinopoiskUrlLookup(signal);
  if (!lookup.ok) {
    return coded(lookup);
  }
  return coded(await new FillMissingKinopoiskUrls(repository, lookup.value).execute(progress, signal));
}

export async function fillMissingAlternativePosters(
  progress: (report: PosterProgress) => void,
  signal?: AbortSignal,
): Promise<Answer<PosterProgress>> {
  const lookup = await fanartLookup(signal);
  if (!lookup.ok) {
    return coded(lookup);
  }
  return coded(await new FillMissingAlternativePosters(repository, lookup.value).execute(progress, signal));
}

export type MovieFilters = {
  watched?: boolean;
  tag?: string;
  rarity?: RarityFilter;
  /** `false` keeps films with no score. A number keeps that score. */
  rated?: boolean | number;
  title?: string;
};

export async function listMovies(
  key: SortKey,
  ascending: boolean,
  filters: MovieFilters = {},
): Promise<Answer<MovieListBody>> {
  const listed = await new ListMovies(repository).execute({
    sort: { key, ascending },
    watched: filters.watched ?? null,
    tag: filters.tag ?? null,
    rarity: filters.rarity ?? null,
    rated: filters.rated ?? null,
    title: filters.title ?? null,
  });
  if (!listed.ok) {
    return coded(listed);
  }
  return coded(ok(presentList(listed.value)));
}

export async function addMovie(
  draft: NewMovie,
  suggestion?: { title: string; year: number | null; imdbId?: string; kinopoiskUrl?: string },
): Promise<Answer<MovieBody>> {
  let imdbId = draft.imdbId;
  let kinopoiskUrl = draft.kinopoiskUrl;
  let alternativePosterUrl = draft.alternativePosterUrl;
  if (suggestion) {
    imdbId = suggestion.imdbId ?? imdbId;
    kinopoiskUrl = suggestion.kinopoiskUrl ?? kinopoiskUrl;
    if (!imdbId) {
      const lookup = await kinopoiskLookup();
      if (lookup.ok) {
        const found = await lookup.value.findImdbId(suggestion.title, suggestion.year);
        if (found.ok && found.value) {
          imdbId = found.value;
        }
      }
    }
    if (!kinopoiskUrl) {
      const lookup = await kinopoiskUrlLookup();
      if (lookup.ok) {
        const found = await lookup.value.findKinopoiskUrl(suggestion.title, suggestion.year);
        if (found.ok && found.value) {
          kinopoiskUrl = found.value;
        }
      }
    }
    if (imdbId && !alternativePosterUrl) {
      const lookup = await fanartLookup();
      if (lookup.ok) {
        const found = await lookup.value.posterFor(imdbId);
        if (found.ok && found.value) {
          alternativePosterUrl = found.value;
        }
      }
    }
  }
  const saved = await new AddMovie(repository).execute({ ...draft, imdbId, kinopoiskUrl, alternativePosterUrl });
  if (!saved.ok) {
    return coded(saved);
  }
  return coded(ok(presentMovie(saved.value)));
}

export async function deleteMovie(id: string): Promise<Answer<void>> {
  const removed = await new DeleteMovie(repository).execute(movieId(id));
  if (!removed.ok) {
    return coded(removed);
  }
  return coded(ok(undefined));
}

export async function reviseMovie(id: string, revision: MovieRevision): Promise<Answer<MovieBody>> {
  const updated = await new ReviseMovie(repository).execute(movieId(id), revision);
  if (!updated.ok) {
    return coded(updated);
  }
  return coded(ok(presentMovie(updated.value)));
}

export async function setWatched(id: string, watched: boolean): Promise<Answer<MovieBody>> {
  const updated = await new SetWatched(repository).execute(movieId(id), watched);
  if (!updated.ok) {
    return coded(updated);
  }
  return coded(ok(presentMovie(updated.value)));
}

export async function rateMovie(id: string, score: number): Promise<Answer<MovieBody>> {
  const updated = await new RateMovie(repository).execute(movieId(id), score);
  if (!updated.ok) {
    return coded(updated);
  }
  return coded(ok(presentMovie(updated.value)));
}

export async function clearRating(id: string): Promise<Answer<MovieBody>> {
  const updated = await new ClearRating(repository).execute(movieId(id));
  if (!updated.ok) {
    return coded(updated);
  }
  return coded(ok(presentMovie(updated.value)));
}

export async function setRarity(id: string, rarity: Rarity | null): Promise<Answer<MovieBody>> {
  const updated = await new SetRarity(repository).execute(movieId(id), rarity);
  if (!updated.ok) {
    return coded(updated);
  }
  return coded(ok(presentMovie(updated.value)));
}

export type RandomPick = {
  /** `null` keeps both watched and unwatched films. */
  watched: boolean | null;
  count: number;
  yearFrom: number | null;
  yearExact: number | null;
  yearTo: number | null;
  tag: string | null;
  /**
   * `null` keeps every film, `false` keeps films with no score,
   * `true` keeps any score, and a number keeps that score.
   */
  rated: boolean | number | null;
};

export async function randomMovie(pick: RandomPick): Promise<Answer<MovieBody[]>> {
  const picked = await new PickRandomMovie(repository, random).execute({
    watched: pick.watched,
    count: pick.count,
    yearFrom: pick.yearFrom,
    yearExact: pick.yearExact,
    yearTo: pick.yearTo,
    tag: pick.tag,
    rated: pick.rated,
  });
  if (!picked.ok) {
    return coded(picked);
  }
  return coded(ok(picked.value.map(presentMovie)));
}

export async function prepareImport(
  kind: ImportKind,
  files: IncomingFile[],
  pasted: string,
  progress?: (report: ImportProgress) => void,
): Promise<Answer<ImportPreview>> {
  return { ok: true, value: readIncoming(kind, files, pasted, progress) };
}

export async function importLibrary(files: LibraryDocument[]): Promise<Answer<ImportReport>> {
  const imported = coded(await new ImportLibrary(repository).execute(files));
  if (imported.ok && imported.value.stored > 0) {
    await repository.sync();
  }
  return imported;
}

export async function exportLibrary(kind: ExportKind = "folder"): Promise<Answer<ExportPayload>> {
  await repository.sync();
  const documents = await repository.readAll();
  if (!documents.ok) {
    return coded(documents);
  }
  return { ok: true, value: writeOutgoing(kind, documents.value) };
}

export async function clearLibrary(): Promise<Answer<void>> {
  const cleared = coded(await new ClearLibrary(repository).execute());
  if (cleared.ok) {
    await repository.sync();
  }
  return cleared;
}

export type { ImportReport, LibraryDocument, RarityFilter, SortKey, StoredRarity };
export type { ExportKind, ExportPayload, ImportKind, ImportPreview, ImportProgress, IncomingFile };
