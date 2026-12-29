import "fake-indexeddb/auto";
import { expect, it } from "vitest";

import { MovieId, type Result } from "../domain/index";
import { contentHash } from "./contentHash";
import type {
  DeleteResult,
  DropboxRemote,
  RemoteChange,
  RemoteFile,
  UploadMode,
  UploadResult,
} from "./dropbox";
import { SETTINGS_FILE } from "./dropbox";
import { IndexedDbMovieRepository } from "./indexedDb";
import { renderMovie } from "./markdown";
import { SyncedMovieRepository } from "./syncedLibrary";
import { SyncStore } from "./syncStore";

it("uploads a local movie and downloads a remote movie on an empty side", async () => {
  const remote = new MemoryDropbox();
  const library = await connectedLibrary(remote);
  const added = await library.add({ title: "Белый", year: 2000, watched: false, tags: [] });
  expect(added.ok).toBe(true);
  expect((await library.sync()).ok).toBe(true);
  expect(remote.names()).toContain("Белый.md");

  const otherRemote = remote;
  const empty = await connectedLibrary(otherRemote, "empty");
  const synced = await empty.sync();
  expect(synced.ok).toBe(true);
  const listed = await empty.list();
  expect(listed.ok && listed.value.movies.map((movie) => movie.title)).toEqual(["Белый"]);
});

it("asks for a choice when both sides already have movies", async () => {
  const remote = new MemoryDropbox();
  await remote.upload("Из облака.md", movieText("Из облака"), { kind: "add" });
  const local = new IndexedDbMovieRepository(id());
  await local.add({ title: "Местный", year: 2001, watched: false, tags: [] });
  const library = await connectedLibrary(remote, "both", local);
  const status = await library.status();
  expect(status.ok && status.value.choicePending).toBe(true);
  expect(status.ok && status.value.activity).toBe("idle");
  const listed = await library.list();
  expect(listed.ok && listed.value.movies.map((movie) => movie.title)).toEqual(["Местный"]);
});

it("keeps the local library when the first choice is local", async () => {
  const { library, remote } = await pendingChoice();
  expect((await library.chooseLibrary("local")).ok).toBe(true);
  const listed = await library.list();
  expect(listed.ok && listed.value.movies.map((movie) => movie.title)).toEqual(["Местный"]);
  expect(remote.names()).toEqual(["Местный.md"]);
  const status = await library.status();
  expect(status.ok && status.value.choicePending).toBe(false);
});

it("replaces the local library when the first choice is remote", async () => {
  const { library, remote } = await pendingChoice();
  expect((await library.chooseLibrary("remote")).ok).toBe(true);
  const listed = await library.list();
  expect(listed.ok && listed.value.movies.map((movie) => movie.title)).toEqual(["Из облака"]);
  expect(remote.names()).toEqual(["Из облака.md"]);
  const status = await library.status();
  expect(status.ok && status.value.choicePending).toBe(false);
});

it("keeps movies from both sides when the first choice is merge", async () => {
  const { library, remote } = await pendingChoice();
  expect((await library.chooseLibrary("merge")).ok).toBe(true);
  const listed = await library.list();
  expect(listed.ok && listed.value.movies.map((movie) => movie.title).sort()).toEqual(["Из облака", "Местный"]);
  expect(remote.names()).toEqual(["Из облака.md", "Местный.md"]);
  const status = await library.status();
  expect(status.ok && status.value.choicePending).toBe(false);
});

it("keeps both movie texts when the same file changed on two sides", async () => {
  const remote = new MemoryDropbox();
  const library = await connectedLibrary(remote);
  await library.add({ title: "Белый", year: 2000, watched: false, tags: [] });
  expect((await library.sync()).ok).toBe(true);
  await remote.upload("Белый.md", movieText("Облачный"), { kind: "overwrite" });
  await library.setWatched(MovieId.new("Белый.md"), true);
  expect((await library.sync()).ok).toBe(true);
  const status = await library.status();
  expect(status.ok && status.value.conflicts.map((item) => item.name)).toEqual(["Белый.md"]);
  expect(status.ok && status.value.pending).toBe(0);
  const local = await library.readAll();
  expect(local.ok && local.value[0]?.text.includes("watched: true")).toBe(true);
  expect(remote.text("Белый.md")?.includes("Облачный")).toBe(true);
});

it("writes the local movie to Dropbox when a file conflict is kept local", async () => {
  const { library, remote } = await movieConflict();
  expect((await library.resolveConflict("Белый.md", "local")).ok).toBe(true);
  const local = await library.readAll();
  expect(local.ok && local.value[0]?.text.includes("watched: true")).toBe(true);
  expect(remote.text("Белый.md")?.includes("watched: true")).toBe(true);
  const status = await library.status();
  expect(status.ok && status.value.conflicts).toEqual([]);
});

it("writes the remote movie locally when a file conflict is kept remote", async () => {
  const { library, remote } = await movieConflict();
  expect((await library.resolveConflict("Белый.md", "remote")).ok).toBe(true);
  const local = await library.readAll();
  expect(local.ok && local.value[0]?.text.includes("Облачный")).toBe(true);
  expect(remote.text("Белый.md")?.includes("Облачный")).toBe(true);
  const status = await library.status();
  expect(status.ok && status.value.conflicts).toEqual([]);
});

it("keeps both movie texts when a file conflict is kept on both sides", async () => {
  const { library, remote } = await movieConflict();
  expect((await library.resolveConflict("Белый.md", "both")).ok).toBe(true);
  const local = await library.readAll();
  const texts = local.ok ? local.value.map((document) => document.text) : [];
  expect(texts.some((text) => text.includes("watched: true"))).toBe(true);
  expect(texts.some((text) => text.includes("Облачный"))).toBe(true);
  expect(remote.names().filter((name) => name.endsWith(".md")).length).toBe(2);
  const status = await library.status();
  expect(status.ok && status.value.conflicts).toEqual([]);
});

it("pulls a movie file dropped into the app folder and removes a deleted remote file", async () => {
  const remote = new MemoryDropbox();
  const library = await connectedLibrary(remote);
  await remote.upload("Ручной.md", movieText("Ручной"), { kind: "add" });
  expect((await library.sync()).ok).toBe(true);
  let listed = await library.list();
  expect(listed.ok && listed.value.movies.map((movie) => movie.id.asStr())).toEqual(["Ручной.md"]);

  await remote.remove("Ручной.md", null);
  expect((await library.sync()).ok).toBe(true);
  listed = await library.list();
  expect(listed.ok && listed.value.movies).toEqual([]);
});

it("keeps working offline and uploads the local edit when the network returns", async () => {
  const remote = new MemoryDropbox();
  const library = await connectedLibrary(remote);
  await library.add({ title: "Белый", year: 2000, watched: false, tags: [] });
  expect((await library.sync()).ok).toBe(true);
  remote.offline = true;
  const revised = await library.setWatched(MovieId.new("Белый.md"), true);
  expect(revised.ok).toBe(true);
  await new Promise((resolve) => setTimeout(resolve, 500));
  expect(remote.text("Белый.md")?.includes("watched: false")).toBe(true);
  const offline = await library.status();
  expect(offline.ok && offline.value.pending).toBeGreaterThan(0);
  expect(offline.ok && offline.value.problem).toBe("dropbox_unavailable");
  remote.offline = false;
  expect((await library.sync()).ok).toBe(true);
  expect(remote.text("Белый.md")?.includes("watched: true")).toBe(true);
  const online = await library.status();
  expect(online.ok && online.value.pending).toBe(0);
  expect(online.ok && online.value.problem).toBe(null);
  expect(online.ok && online.value.lastSyncedAt).not.toBe(null);
});

it("holds a local upload until the pause ends or sync runs", async () => {
  const remote = new MemoryDropbox();
  const library = await connectedLibrary(remote);
  expect((await library.add({ title: "Белый", year: 2000, watched: false, tags: [] })).ok).toBe(true);
  expect(remote.names()).not.toContain("Белый.md");
  expect((await library.sync()).ok).toBe(true);
  expect(remote.names()).toContain("Белый.md");
});

it("reports a finished sync with no pending edits", async () => {
  const remote = new MemoryDropbox();
  const library = await connectedLibrary(remote);
  const status = await library.status();
  expect(status.ok && status.value.link).toBe("on");
  expect(status.ok && status.value.pending).toBe(0);
  expect(status.ok && status.value.problem).toBe(null);
  expect(status.ok && status.value.lastSyncedAt).not.toBe(null);
});

it("syncs the Kinopoisk key through settings.json and leaves it after disconnect", async () => {
  const remote = new MemoryDropbox();
  const library = await connectedLibrary(remote);
  expect((await library.saveAccess({ key: "local-key", valid: true })).ok).toBe(true);
  expect(remote.text(SETTINGS_FILE)?.includes("local-key")).toBe(true);

  const other = await connectedLibrary(remote, "key");
  const access = await other.readAccess();
  expect(access).toEqual({ ok: true, value: { key: "local-key", valid: true } });

  expect((await other.disconnect()).ok).toBe(true);
  expect(await other.readAccess()).toEqual({ ok: true, value: { key: "local-key", valid: true } });
  expect((await other.list()).ok).toBe(true);
});

it("wipes local and remote movies and keeps the Kinopoisk key", async () => {
  const remote = new MemoryDropbox();
  const library = await connectedLibrary(remote);
  expect((await library.add({ title: "Белый", year: 2000, watched: false, tags: [] })).ok).toBe(true);
  expect((await library.saveAccess({ key: "keep-key", valid: true })).ok).toBe(true);
  expect((await library.sync()).ok).toBe(true);
  expect(remote.names()).toContain("Белый.md");
  expect((await library.replace([])).ok).toBe(true);
  expect((await library.sync()).ok).toBe(true);
  const listed = await library.list();
  expect(listed.ok && listed.value.movies).toEqual([]);
  expect(remote.names()).toEqual([SETTINGS_FILE]);
  expect(remote.text(SETTINGS_FILE)?.includes("keep-key")).toBe(true);
  expect(await library.readAccess()).toEqual({ ok: true, value: { key: "keep-key", valid: true } });
});

it("does not overwrite a different Kinopoisk key without a conflict", async () => {
  const remote = new MemoryDropbox();
  const first = await connectedLibrary(remote);
  await first.saveAccess({ key: "one", valid: true });
  const secondLocal = new IndexedDbMovieRepository(id());
  await secondLocal.saveAccess({ key: "two", valid: true });
  const second = await connectedLibrary(remote, "two", secondLocal);
  const status = await second.status();
  expect(status.ok && status.value.conflicts.map((item) => item.name)).toEqual([SETTINGS_FILE]);
  expect(await second.readAccess()).toEqual({ ok: true, value: { key: "two", valid: true } });
  expect(remote.text(SETTINGS_FILE)?.includes("one")).toBe(true);
});

async function pendingChoice(): Promise<{ library: SyncedMovieRepository; remote: MemoryDropbox }> {
  const remote = new MemoryDropbox();
  await remote.upload("Из облака.md", movieText("Из облака"), { kind: "add" });
  const local = new IndexedDbMovieRepository(id());
  await local.add({ title: "Местный", year: 2001, watched: false, tags: [] });
  const library = await connectedLibrary(remote, "choice", local);
  return { library, remote };
}

async function movieConflict(): Promise<{ library: SyncedMovieRepository; remote: MemoryDropbox }> {
  const remote = new MemoryDropbox();
  const library = await connectedLibrary(remote, "conflict");
  await library.add({ title: "Белый", year: 2000, watched: false, tags: [] });
  expect((await library.sync()).ok).toBe(true);
  await remote.upload("Белый.md", movieText("Облачный"), { kind: "overwrite" });
  await library.setWatched(MovieId.new("Белый.md"), true);
  expect((await library.sync()).ok).toBe(true);
  return { library, remote };
}

async function connectedLibrary(
  remote: MemoryDropbox,
  suffix = "main",
  local = new IndexedDbMovieRepository(`watchlist-${suffix}-${id()}`),
): Promise<SyncedMovieRepository> {
  const store = new SyncStore(`sync-${suffix}-${id()}`);
  await store.write({
    tokens: { accessToken: "token", refreshToken: "refresh", expiresAt: Date.now() + 60_000 },
    cursor: null,
    files: {},
    dirty: [],
    removed: {},
    conflicts: {},
    choicePending: false,
    lastSyncedAt: null,
  });
  const library = new SyncedMovieRepository(local, store, remote);
  const synced = await library.sync();
  if (!synced.ok) {
    throw new Error(synced.error.kind);
  }
  return library;
}

function movieText(title: string, watched = false): string {
  return renderMovie({
    id: MovieId.new(`${title}.md`),
    title,
    year: 2000,
    watched,
    tags: [],
    rarity: null,
  });
}

function id(): string {
  return crypto.randomUUID();
}

class MemoryDropbox implements DropboxRemote {
  offline = false;
  private readonly files = new Map<string, { text: string; rev: string; contentHash: string }>();
  private nextRev = 1;

  names(): string[] {
    return [...this.files.keys()].sort();
  }

  text(name: string): string | undefined {
    return this.files.get(name)?.text;
  }

  async list(): Promise<Result<{ files: RemoteFile[]; cursor: string }>> {
    if (this.offline) {
      return { ok: false, error: { kind: "dropbox_unavailable" } };
    }
    const files: RemoteFile[] = [];
    for (const [name, file] of this.files) {
      files.push({ name, rev: file.rev, contentHash: file.contentHash });
    }
    return { ok: true, value: { files, cursor: "cursor" } };
  }

  async continueList(): Promise<Result<{ changes: RemoteChange[]; cursor: string; reset: boolean }>> {
    return { ok: true, value: { changes: [], cursor: "cursor", reset: false } };
  }

  async download(name: string): Promise<Result<{ text: string; file: RemoteFile } | null>> {
    if (this.offline) {
      return { ok: false, error: { kind: "dropbox_unavailable" } };
    }
    const file = this.files.get(name);
    if (file === undefined) {
      return { ok: true, value: null };
    }
    return {
      ok: true,
      value: { text: file.text, file: { name, rev: file.rev, contentHash: file.contentHash } },
    };
  }

  async upload(name: string, text: string, mode: UploadMode): Promise<Result<UploadResult>> {
    if (this.offline) {
      return { ok: false, error: { kind: "dropbox_unavailable" } };
    }
    const current = this.files.get(name);
    if (mode.kind === "add" && current !== undefined && current.text !== text) {
      return { ok: true, value: { kind: "conflict" } };
    }
    if (mode.kind === "update" && (current === undefined || current.rev !== mode.rev) && current?.text !== text) {
      return { ok: true, value: { kind: "conflict" } };
    }
    const rev = `rev${this.nextRev}`;
    this.nextRev += 1;
    const hash = await contentHash(text);
    this.files.set(name, { text, rev, contentHash: hash });
    return { ok: true, value: { kind: "saved", file: { name, rev, contentHash: hash } } };
  }

  async remove(name: string, rev: string | null): Promise<Result<DeleteResult>> {
    if (this.offline) {
      return { ok: false, error: { kind: "dropbox_unavailable" } };
    }
    const current = this.files.get(name);
    if (current === undefined) {
      return { ok: true, value: { kind: "missing" } };
    }
    if (rev !== null && current.rev !== rev) {
      return { ok: true, value: { kind: "conflict" } };
    }
    this.files.delete(name);
    return { ok: true, value: { kind: "removed" } };
  }

  async longpoll(): Promise<Result<{ changes: boolean; backoff: number | null }>> {
    return { ok: true, value: { changes: false, backoff: null } };
  }

  async revoke(): Promise<Result<void>> {
    return { ok: true, value: undefined };
  }
}