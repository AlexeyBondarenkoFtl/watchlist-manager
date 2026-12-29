import { err, ok, type LibraryDocument, type Result } from "../domain/index";
import { contentHash } from "./contentHash";
import { movieRootName, type DropboxRemote, type RemoteFile, type UploadMode } from "./dropbox";
import type { IndexedDbMovieRepository } from "./indexedDb";
import { allocateFileName } from "./markdown";
import type { FileConflict, SyncState } from "./syncStore";

export type MovieSync = {
  local: IndexedDbMovieRepository;
  remote: DropboxRemote;
  applyingRemote: boolean;
};

export async function movieMap(local: IndexedDbMovieRepository): Promise<Result<Map<string, string>>> {
  const documents = await local.readAll();
  if (!documents.ok) {
    return documents;
  }
  const movies = new Map<string, string>();
  for (const document of documents.value) {
    movies.set(document.name, document.text);
  }
  return ok(movies);
}

export async function writeLocalMovie(
  local: IndexedDbMovieRepository,
  name: string,
  text: string | null,
): Promise<Result<void>> {
  const current = await local.readAll();
  if (!current.ok) {
    return current;
  }
  const next = current.value.filter((document) => document.name !== name);
  if (text !== null) {
    next.push({ name, text });
  }
  return local.replace(next);
}

export async function pushMovie(
  remote: DropboxRemote,
  name: string,
  text: string,
  mode: UploadMode,
): Promise<Result<RemoteFile | "conflict">> {
  const uploaded = await remote.upload(name, text, mode);
  if (!uploaded.ok) {
    return uploaded;
  }
  if (uploaded.value.kind === "conflict") {
    return ok("conflict");
  }
  return ok(uploaded.value.file);
}

export async function recordMovieConflict(
  remote: DropboxRemote,
  state: SyncState,
  name: string,
  localText: string | null,
  remoteFile: RemoteFile | null,
): Promise<void> {
  let remoteText: string | null = null;
  let remoteRev: string | null = remoteFile?.rev ?? null;
  let remoteHash: string | null = remoteFile?.contentHash ?? null;
  if (remoteFile !== null) {
    const downloaded = await remote.download(name);
    if (downloaded.ok && downloaded.value !== null) {
      remoteText = downloaded.value.text;
      remoteRev = downloaded.value.file.rev;
      remoteHash = downloaded.value.file.contentHash;
    }
  }
  state.conflicts[name] = { name, localText, remoteText, remoteRev, remoteHash };
}

export async function reconcileMovies(
  ports: MovieSync,
  state: SyncState,
  remoteMovies: Map<string, RemoteFile>,
): Promise<Result<void>> {
  const local = await movieMap(ports.local);
  if (!local.ok) {
    return local;
  }
  const names = new Set([...local.value.keys(), ...remoteMovies.keys(), ...Object.keys(state.files)]);
  ports.applyingRemote = true;
  try {
    for (const name of names) {
      if (state.conflicts[name] !== undefined) {
        continue;
      }
      const localText = local.value.get(name) ?? null;
      const remote = remoteMovies.get(name) ?? null;
      const synced = state.files[name];
      if (localText !== null && remote !== null) {
        const localHash = await contentHash(localText);
        if (localHash === remote.contentHash) {
          state.files[name] = { rev: remote.rev, contentHash: remote.contentHash };
          state.dirty = state.dirty.filter((item) => item !== name);
          continue;
        }
        if (synced === undefined) {
          await recordMovieConflict(ports.remote, state, name, localText, remote);
          continue;
        }
        const localDirty = localHash !== synced.contentHash;
        const remoteDirty = remote.rev !== synced.rev;
        if (localDirty && remoteDirty) {
          await recordMovieConflict(ports.remote, state, name, localText, remote);
          continue;
        }
        if (remoteDirty) {
          const downloaded = await ports.remote.download(name);
          if (!downloaded.ok) {
            return downloaded;
          }
          if (downloaded.value !== null) {
            const written = await writeLocalMovie(ports.local, name, downloaded.value.text);
            if (!written.ok) {
              return written;
            }
            state.files[name] = {
              rev: downloaded.value.file.rev,
              contentHash: downloaded.value.file.contentHash,
            };
            local.value.set(name, downloaded.value.text);
          }
          continue;
        }
        const uploaded = await pushMovie(ports.remote, name, localText, { kind: "update", rev: synced.rev });
        if (!uploaded.ok) {
          return uploaded;
        }
        if (uploaded.value === "conflict") {
          await recordMovieConflict(ports.remote, state, name, localText, remote);
        } else {
          state.files[name] = uploaded.value;
          state.dirty = state.dirty.filter((item) => item !== name);
        }
        continue;
      }
      if (localText !== null && remote === null) {
        const localHash = await contentHash(localText);
        if (synced !== undefined && localHash === synced.contentHash) {
          const dropped = await writeLocalMovie(ports.local, name, null);
          if (!dropped.ok) {
            return dropped;
          }
          delete state.files[name];
          local.value.delete(name);
          continue;
        }
        if (synced !== undefined && localHash !== synced.contentHash) {
          await recordMovieConflict(ports.remote, state, name, localText, null);
          continue;
        }
        const uploaded = await pushMovie(ports.remote, name, localText, { kind: "add" });
        if (!uploaded.ok) {
          return uploaded;
        }
        if (uploaded.value === "conflict") {
          const current = await ports.remote.download(name);
          if (!current.ok) {
            return current;
          }
          await recordMovieConflict(ports.remote, state, name, localText, current.value?.file ?? null);
        } else {
          state.files[name] = uploaded.value;
          state.dirty = state.dirty.filter((item) => item !== name);
        }
        continue;
      }
      if (localText === null && remote !== null) {
        if (state.removed[name] !== undefined) {
          const expected = state.removed[name];
          if (expected === null || expected === remote.rev) {
            const removed = await ports.remote.remove(name, remote.rev);
            if (!removed.ok) {
              return removed;
            }
            if (removed.value.kind === "conflict") {
              await recordMovieConflict(ports.remote, state, name, null, remote);
            } else {
              delete state.removed[name];
              delete state.files[name];
            }
          } else {
            await recordMovieConflict(ports.remote, state, name, null, remote);
          }
          continue;
        }
        const downloaded = await ports.remote.download(name);
        if (!downloaded.ok) {
          return downloaded;
        }
        if (downloaded.value !== null) {
          const written = await writeLocalMovie(ports.local, name, downloaded.value.text);
          if (!written.ok) {
            return written;
          }
          state.files[name] = {
            rev: downloaded.value.file.rev,
            contentHash: downloaded.value.file.contentHash,
          };
          local.value.set(name, downloaded.value.text);
        }
      }
    }
  } finally {
    ports.applyingRemote = false;
  }
  return ok(undefined);
}

export async function forceLocalMovie(
  remote: DropboxRemote,
  name: string,
  conflict: FileConflict,
): Promise<Result<Record<string, { rev: string; contentHash: string }>>> {
  if (conflict.localText === null) {
    const removed = await remote.remove(name, conflict.remoteRev);
    if (!removed.ok) {
      return removed;
    }
    return ok({});
  }
  const mode: UploadMode = conflict.remoteRev === null ? { kind: "add" } : { kind: "overwrite" };
  const uploaded = await pushMovie(remote, name, conflict.localText, mode);
  if (!uploaded.ok) {
    return uploaded;
  }
  if (uploaded.value === "conflict") {
    return err({ kind: "dropbox_unavailable" });
  }
  return ok({ [name]: uploaded.value });
}

export async function keepBothMovies(
  ports: MovieSync,
  name: string,
  conflict: FileConflict,
): Promise<Result<void>> {
  if (conflict.localText === null || conflict.remoteText === null) {
    const kept = conflict.localText ?? conflict.remoteText;
    const applied = await writeLocalMovie(ports.local, name, kept);
    if (!applied.ok) {
      return applied;
    }
    if (kept !== null) {
      const uploaded = await pushMovie(ports.remote, name, kept, { kind: "overwrite" });
      if (!uploaded.ok) {
        return uploaded;
      }
    }
    return ok(undefined);
  }
  const local = await movieMap(ports.local);
  if (!local.ok) {
    return local;
  }
  const names = new Set(local.value.keys());
  const copy = allocateFileName(names, name.endsWith(".md") ? name.slice(0, -3) : name);
  const written = await writeLocalMovie(ports.local, copy, conflict.remoteText);
  if (!written.ok) {
    return written;
  }
  const uploadedCopy = await pushMovie(ports.remote, copy, conflict.remoteText, { kind: "add" });
  if (!uploadedCopy.ok) {
    return uploadedCopy;
  }
  const uploadedLocal = await pushMovie(ports.remote, name, conflict.localText, { kind: "overwrite" });
  if (!uploadedLocal.ok) {
    return uploadedLocal;
  }
  return ok(undefined);
}

export async function replaceLocalFromRemote(ports: MovieSync): Promise<Result<void>> {
  const listed = await ports.remote.list();
  if (!listed.ok) {
    return listed;
  }
  const documents: LibraryDocument[] = [];
  ports.applyingRemote = true;
  try {
    for (const file of listed.value.files) {
      if (!movieRootName(file.name)) {
        continue;
      }
      const downloaded = await ports.remote.download(file.name);
      if (!downloaded.ok) {
        return downloaded;
      }
      if (downloaded.value !== null) {
        documents.push({ name: file.name, text: downloaded.value.text });
      }
    }
    return ports.local.replace(documents);
  } finally {
    ports.applyingRemote = false;
  }
}

export async function replaceRemoteFromLocal(ports: MovieSync): Promise<Result<void>> {
  const listed = await ports.remote.list();
  if (!listed.ok) {
    return listed;
  }
  const local = await movieMap(ports.local);
  if (!local.ok) {
    return local;
  }
  for (const file of listed.value.files) {
    if (movieRootName(file.name) && !local.value.has(file.name)) {
      const removed = await ports.remote.remove(file.name, file.rev);
      if (!removed.ok) {
        return removed;
      }
    }
  }
  for (const [name, text] of local.value) {
    const uploaded = await pushMovie(ports.remote, name, text, { kind: "overwrite" });
    if (!uploaded.ok) {
      return uploaded;
    }
  }
  return ok(undefined);
}
