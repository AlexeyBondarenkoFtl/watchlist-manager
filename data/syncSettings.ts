import {
  ok,
  type FanartAccess,
  type KinopoiskAccess,
  type Result,
} from "../domain/index";
import { contentHash } from "./contentHash";
import { SETTINGS_FILE, type DropboxRemote, type RemoteFile, type UploadMode } from "./dropbox";
import type { IndexedDbMovieRepository } from "./indexedDb";
import {
  parseSettingsDocument,
  renderSettingsDocument,
  sameSettings,
} from "./settingsDocument";
import { pushMovie } from "./syncMovies";
import type { FileConflict, SyncState } from "./syncStore";

export type SettingsSync = {
  local: IndexedDbMovieRepository;
  remote: DropboxRemote;
};

export async function localSettings(
  local: IndexedDbMovieRepository,
): Promise<Result<{ kinopoisk: KinopoiskAccess | null; fanart: FanartAccess | null }>> {
  const kinopoisk = await local.readAccess();
  if (!kinopoisk.ok) {
    return kinopoisk;
  }
  const fanart = await local.readFanart();
  if (!fanart.ok) {
    return fanart;
  }
  return ok({ kinopoisk: kinopoisk.value, fanart: fanart.value });
}

async function saveLocalSettings(
  local: IndexedDbMovieRepository,
  kinopoisk: KinopoiskAccess | null,
  fanart: FanartAccess | null,
): Promise<Result<void>> {
  const savedKey = await local.saveAccess(kinopoisk);
  if (!savedKey.ok) {
    return savedKey;
  }
  return local.saveFanart(fanart);
}

function recordSettingsConflict(
  state: SyncState,
  localText: string,
  remote: { text: string; file: RemoteFile } | null,
): void {
  state.conflicts[SETTINGS_FILE] = {
    name: SETTINGS_FILE,
    localText,
    remoteText: remote?.text ?? null,
    remoteRev: remote?.file.rev ?? null,
    remoteHash: remote?.file.contentHash ?? null,
  };
}

export async function reconcileSettings(
  ports: SettingsSync,
  state: SyncState,
  remote: RemoteFile | null,
): Promise<Result<void>> {
  if (state.conflicts[SETTINGS_FILE] !== undefined) {
    return ok(undefined);
  }
  const local = await localSettings(ports.local);
  if (!local.ok) {
    return local;
  }
  const localText = renderSettingsDocument(null, local.value.kinopoisk, local.value.fanart);
  const localEmpty = local.value.kinopoisk === null && local.value.fanart === null;
  const synced = state.files[SETTINGS_FILE];
  if (remote === null) {
    if (localEmpty) {
      delete state.files[SETTINGS_FILE];
      return ok(undefined);
    }
    const uploaded = await pushMovie(
      ports.remote,
      SETTINGS_FILE,
      localText,
      synced === undefined ? { kind: "add" } : { kind: "update", rev: synced.rev },
    );
    if (!uploaded.ok) {
      return uploaded;
    }
    if (uploaded.value === "conflict") {
      const downloaded = await ports.remote.download(SETTINGS_FILE);
      if (!downloaded.ok) {
        return downloaded;
      }
      recordSettingsConflict(state, localText, downloaded.value);
    } else {
      state.files[SETTINGS_FILE] = uploaded.value;
      state.dirty = state.dirty.filter((item) => item !== SETTINGS_FILE);
    }
    return ok(undefined);
  }
  const downloaded = await ports.remote.download(SETTINGS_FILE);
  if (!downloaded.ok) {
    return downloaded;
  }
  if (downloaded.value === null) {
    return ok(undefined);
  }
  const remoteDoc = parseSettingsDocument(downloaded.value.text);
  if (remoteDoc === null) {
    return ok(undefined);
  }
  const remoteEmpty = remoteDoc.kinopoisk === null && remoteDoc.fanart === null;
  if (sameSettings(local.value, remoteDoc) && (localEmpty ? downloaded.value.text.trim() === "{}" || remoteEmpty : true)) {
    if (sameSettings(local.value, remoteDoc)) {
      state.files[SETTINGS_FILE] = {
        rev: downloaded.value.file.rev,
        contentHash: downloaded.value.file.contentHash,
      };
      state.dirty = state.dirty.filter((item) => item !== SETTINGS_FILE);
      if (!localEmpty || remoteEmpty) {
        return ok(undefined);
      }
    }
  }
  if (sameSettings(local.value, remoteDoc)) {
    state.files[SETTINGS_FILE] = {
      rev: downloaded.value.file.rev,
      contentHash: downloaded.value.file.contentHash,
    };
    return ok(undefined);
  }
  if (localEmpty && !remoteEmpty) {
    const saved = await saveLocalSettings(ports.local, remoteDoc.kinopoisk, remoteDoc.fanart);
    if (!saved.ok) {
      return saved;
    }
    state.files[SETTINGS_FILE] = {
      rev: downloaded.value.file.rev,
      contentHash: downloaded.value.file.contentHash,
    };
    return ok(undefined);
  }
  if (!localEmpty && remoteEmpty && synced === undefined) {
    const uploaded = await pushMovie(
      ports.remote,
      SETTINGS_FILE,
      renderSettingsDocument(remoteDoc, local.value.kinopoisk, local.value.fanart),
      { kind: "update", rev: downloaded.value.file.rev },
    );
    if (!uploaded.ok) {
      return uploaded;
    }
    if (uploaded.value !== "conflict") {
      state.files[SETTINGS_FILE] = uploaded.value;
    }
    return ok(undefined);
  }
  const localHash = await contentHash(localText);
  const localDirty = synced === undefined ? !localEmpty : localHash !== synced.contentHash && !sameSettings(local.value, remoteDoc);
  const remoteDirty = synced === undefined ? true : downloaded.value.file.rev !== synced.rev;
  if ((synced !== undefined && localDirty && remoteDirty) || (synced === undefined && !localEmpty && !remoteEmpty)) {
    recordSettingsConflict(state, localText, downloaded.value);
    return ok(undefined);
  }
  if (remoteDirty || synced === undefined) {
    const saved = await saveLocalSettings(ports.local, remoteDoc.kinopoisk, remoteDoc.fanart);
    if (!saved.ok) {
      return saved;
    }
    state.files[SETTINGS_FILE] = {
      rev: downloaded.value.file.rev,
      contentHash: downloaded.value.file.contentHash,
    };
    return ok(undefined);
  }
  const uploaded = await pushMovie(
    ports.remote,
    SETTINGS_FILE,
    renderSettingsDocument(remoteDoc, local.value.kinopoisk, local.value.fanart),
    { kind: "update", rev: downloaded.value.file.rev },
  );
  if (!uploaded.ok) {
    return uploaded;
  }
  if (uploaded.value === "conflict") {
    recordSettingsConflict(state, localText, downloaded.value);
  } else {
    state.files[SETTINGS_FILE] = uploaded.value;
    state.dirty = state.dirty.filter((item) => item !== SETTINGS_FILE);
  }
  return ok(undefined);
}

export async function resolveSettingsConflict(
  ports: SettingsSync,
  state: SyncState,
  conflict: FileConflict,
  choice: "local" | "remote" | "both",
): Promise<Result<void>> {
  if (choice === "remote") {
    const parsed = conflict.remoteText === null ? null : parseSettingsDocument(conflict.remoteText);
    const saved = await saveLocalSettings(ports.local, parsed?.kinopoisk ?? null, parsed?.fanart ?? null);
    if (!saved.ok) {
      return saved;
    }
    if (conflict.remoteRev !== null && conflict.remoteHash !== null) {
      state.files[SETTINGS_FILE] = { rev: conflict.remoteRev, contentHash: conflict.remoteHash };
    }
    return ok(undefined);
  }
  const local = await localSettings(ports.local);
  if (!local.ok) {
    return local;
  }
  const remoteDoc = conflict.remoteText === null ? null : parseSettingsDocument(conflict.remoteText);
  const text = renderSettingsDocument(remoteDoc, local.value.kinopoisk, local.value.fanart);
  const mode: UploadMode = conflict.remoteRev === null ? { kind: "add" } : { kind: "overwrite" };
  const uploaded = await pushMovie(ports.remote, SETTINGS_FILE, text, mode);
  if (!uploaded.ok) {
    return uploaded;
  }
  if (uploaded.value !== "conflict") {
    state.files[SETTINGS_FILE] = uploaded.value;
  }
  return ok(undefined);
}
