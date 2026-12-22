import { err, ok, type Result } from "../domain/error";
import type { DropboxTokens } from "./syncStore";

export const DROPBOX_CLIENT_ID = "rfhptr5fyykh2qd";
export const DROPBOX_SCOPES =
  "account_info.read files.metadata.read files.content.read files.content.write";
export const SETTINGS_FILE = "settings.json";

const AUTHORIZE = "https://www.dropbox.com/oauth2/authorize";
const TOKEN = "https://api.dropboxapi.com/oauth2/token";
const API = "https://api.dropboxapi.com/2";
const CONTENT = "https://content.dropboxapi.com/2";
const NOTIFY = "https://notify.dropboxapi.com/2";
const CORS_TYPE = "text/plain; charset=dropbox-cors-hack";
const PKCE_KEY = "dropbox-pkce";

export type RemoteFile = {
  name: string;
  rev: string;
  contentHash: string;
};

export type RemoteChange =
  | { kind: "file"; file: RemoteFile }
  | { kind: "deleted"; name: string };

export type UploadMode =
  | { kind: "add" }
  | { kind: "update"; rev: string }
  | { kind: "overwrite" };

export type UploadResult = { kind: "saved"; file: RemoteFile } | { kind: "conflict" };

export type DeleteResult = { kind: "removed" } | { kind: "conflict" } | { kind: "missing" };

export interface DropboxRemote {
  list(): Promise<Result<{ files: RemoteFile[]; cursor: string }>>;
  continueList(cursor: string): Promise<Result<{ changes: RemoteChange[]; cursor: string; reset: boolean }>>;
  download(name: string): Promise<Result<{ text: string; file: RemoteFile } | null>>;
  upload(name: string, text: string, mode: UploadMode): Promise<Result<UploadResult>>;
  remove(name: string, rev: string | null): Promise<Result<DeleteResult>>;
  longpoll(cursor: string, signal: AbortSignal): Promise<Result<{ changes: boolean; backoff: number | null }>>;
  revoke(): Promise<Result<void>>;
}

export type PkceSession = {
  verifier: string;
  state: string;
  redirectUri: string;
};

type RpcOutcome =
  | { status: "ok"; value: unknown }
  | { status: "auth" }
  | { status: "unavailable" }
  | { status: "not_found" }
  | { status: "conflict" }
  | { status: "reset" };

export function dropboxRedirectUri(origin: string): string | null {
  if (origin === "http://127.0.0.1:1420") {
    return "http://127.0.0.1:1420/";
  }
  if (origin === "http://localhost:1420") {
    return "http://localhost:1420/";
  }
  if (origin === "https://alexeybondarenkoftl.github.io") {
    return "https://alexeybondarenkoftl.github.io/watchlist-manager/";
  }
  return null;
}

export async function beginDropboxAuth(origin: string): Promise<Result<string>> {
  const redirectUri = dropboxRedirectUri(origin);
  if (redirectUri === null) {
    return err({ kind: "dropbox_auth" });
  }
  const verifier = randomUrl(32);
  const state = randomUrl(16);
  const challenge = await pkceChallenge(verifier);
  sessionStorage.setItem(PKCE_KEY, JSON.stringify({ verifier, state, redirectUri } satisfies PkceSession));
  const params = new URLSearchParams({
    client_id: DROPBOX_CLIENT_ID,
    response_type: "code",
    redirect_uri: redirectUri,
    token_access_type: "offline",
    code_challenge: challenge,
    code_challenge_method: "S256",
    scope: DROPBOX_SCOPES,
    state,
  });
  return ok(`${AUTHORIZE}?${params}`);
}

export function readPkceSession(): PkceSession | null {
  const raw = sessionStorage.getItem(PKCE_KEY);
  if (raw === null) {
    return null;
  }
  try {
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value)) {
      return null;
    }
    if (
      typeof value.verifier !== "string" ||
      typeof value.state !== "string" ||
      typeof value.redirectUri !== "string"
    ) {
      return null;
    }
    return { verifier: value.verifier, state: value.state, redirectUri: value.redirectUri };
  } catch {
    return null;
  }
}

export function clearPkceSession(): void {
  sessionStorage.removeItem(PKCE_KEY);
}

export async function exchangeDropboxCode(
  code: string,
  session: PkceSession,
): Promise<Result<DropboxTokens>> {
  const body = new URLSearchParams({
    code,
    grant_type: "authorization_code",
    client_id: DROPBOX_CLIENT_ID,
    code_verifier: session.verifier,
    redirect_uri: session.redirectUri,
  });
  const tokens = await tokenRequest(body);
  if (!tokens.ok) {
    return tokens;
  }
  if (tokens.value.refreshToken === "") {
    return err({ kind: "dropbox_auth" });
  }
  return tokens;
}

export async function refreshDropboxToken(refreshToken: string): Promise<Result<DropboxTokens>> {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    client_id: DROPBOX_CLIENT_ID,
  });
  const refreshed = await tokenRequest(body);
  if (!refreshed.ok) {
    return refreshed;
  }
  return ok({ ...refreshed.value, refreshToken });
}

export class DropboxClient implements DropboxRemote {
  constructor(private readonly accessToken: () => Promise<Result<string>>) {}

  async list(): Promise<Result<{ files: RemoteFile[]; cursor: string }>> {
    const started = await this.rpc("/files/list_folder", {
      path: "",
      recursive: false,
      include_deleted: false,
    });
    if (started.status === "not_found") {
      const cursor = await this.latestCursor();
      if (!cursor.ok) {
        return cursor;
      }
      return ok({ files: [], cursor: cursor.value });
    }
    const listed = rpcResult(started);
    if (!listed.ok) {
      return listed;
    }
    return this.collectFiles(listed.value);
  }

  async continueList(
    cursor: string,
  ): Promise<Result<{ changes: RemoteChange[]; cursor: string; reset: boolean }>> {
    const changes: RemoteChange[] = [];
    let next = cursor;
    for (;;) {
      const page = await this.rpc("/files/list_folder/continue", { cursor: next });
      if (page.status === "reset") {
        return ok({ changes: [], cursor, reset: true });
      }
      const listed = rpcResult(page);
      if (!listed.ok) {
        return listed;
      }
      if (!isRecord(listed.value) || typeof listed.value.cursor !== "string") {
        return err({ kind: "dropbox_unavailable" });
      }
      next = listed.value.cursor;
      const entries = Array.isArray(listed.value.entries) ? listed.value.entries : [];
      for (const entry of entries) {
        const change = remoteChange(entry);
        if (change !== null) {
          changes.push(change);
        }
      }
      if (listed.value.has_more !== true) {
        return ok({ changes, cursor: next, reset: false });
      }
    }
  }

  async download(name: string): Promise<Result<{ text: string; file: RemoteFile } | null>> {
    const token = await this.accessToken();
    if (!token.ok) {
      return token;
    }
    try {
      const response = await fetch(contentUrl("/files/download", { path: rootPath(name) }, token.value), {
        method: "POST",
        headers: { "Content-Type": CORS_TYPE },
        referrerPolicy: "no-referrer",
        cache: "no-store",
      });
      if (response.status === 401) {
        return err({ kind: "dropbox_auth" });
      }
      if (response.status === 409) {
        return ok(null);
      }
      if (!response.ok) {
        return err({ kind: "dropbox_unavailable" });
      }
      const text = await response.text();
      const meta = await this.metadata(name);
      if (!meta.ok) {
        return meta;
      }
      if (meta.value === null) {
        return ok(null);
      }
      return ok({ text, file: meta.value });
    } catch {
      return err({ kind: "dropbox_unavailable" });
    }
  }

  async upload(name: string, text: string, mode: UploadMode): Promise<Result<UploadResult>> {
    const token = await this.accessToken();
    if (!token.ok) {
      return token;
    }
    const arg = {
      path: rootPath(name),
      mode: writeMode(mode),
      autorename: false,
      mute: true,
      strict_conflict: true,
    };
    try {
      const response = await fetch(contentUrl("/files/upload", arg, token.value), {
        method: "POST",
        headers: { "Content-Type": CORS_TYPE },
        body: text,
        referrerPolicy: "no-referrer",
        cache: "no-store",
      });
      if (response.status === 401) {
        return err({ kind: "dropbox_auth" });
      }
      if (response.status === 409) {
        return ok({ kind: "conflict" });
      }
      if (!response.ok) {
        return err({ kind: "dropbox_unavailable" });
      }
      const body: unknown = await response.json();
      const file = remoteFile(body);
      if (file === null) {
        return err({ kind: "dropbox_unavailable" });
      }
      return ok({ kind: "saved", file });
    } catch {
      return err({ kind: "dropbox_unavailable" });
    }
  }

  async remove(name: string, rev: string | null): Promise<Result<DeleteResult>> {
    const payload: Record<string, unknown> = { path: rootPath(name) };
    if (rev !== null) {
      payload.parent_rev = rev;
    }
    const removed = await this.rpc("/files/delete_v2", payload);
    if (removed.status === "not_found") {
      return ok({ kind: "missing" });
    }
    if (removed.status === "conflict") {
      return ok({ kind: "conflict" });
    }
    const result = rpcResult(removed);
    if (!result.ok) {
      return result;
    }
    return ok({ kind: "removed" });
  }

  async longpoll(
    cursor: string,
    signal: AbortSignal,
  ): Promise<Result<{ changes: boolean; backoff: number | null }>> {
    try {
      const url = new URL(`${NOTIFY}/files/list_folder/longpoll`);
      url.searchParams.set("reject_cors_preflight", "true");
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": CORS_TYPE },
        body: JSON.stringify({ cursor, timeout: 30 }),
        referrerPolicy: "no-referrer",
        cache: "no-store",
        signal,
      });
      if (!response.ok) {
        return err({ kind: "dropbox_unavailable" });
      }
      const body: unknown = await response.json();
      if (!isRecord(body) || typeof body.changes !== "boolean") {
        return err({ kind: "dropbox_unavailable" });
      }
      return ok({
        changes: body.changes,
        backoff: typeof body.backoff === "number" ? body.backoff : null,
      });
    } catch {
      return err({ kind: "dropbox_unavailable" });
    }
  }

  async revoke(): Promise<Result<void>> {
    const revoked = await this.rpc("/auth/token/revoke", null);
    if (revoked.status === "auth") {
      return ok(undefined);
    }
    const result = rpcResult(revoked);
    if (!result.ok) {
      return result;
    }
    return ok(undefined);
  }

  private async metadata(name: string): Promise<Result<RemoteFile | null>> {
    const found = await this.rpc("/files/get_metadata", { path: rootPath(name) });
    if (found.status === "not_found") {
      return ok(null);
    }
    const result = rpcResult(found);
    if (!result.ok) {
      return result;
    }
    return ok(remoteFile(result.value));
  }

  private async latestCursor(): Promise<Result<string>> {
    const latest = await this.rpc("/files/list_folder/get_latest_cursor", {
      path: "",
      recursive: false,
    });
    if (latest.status === "not_found") {
      return ok("");
    }
    const result = rpcResult(latest);
    if (!result.ok) {
      return result;
    }
    if (!isRecord(result.value) || typeof result.value.cursor !== "string") {
      return err({ kind: "dropbox_unavailable" });
    }
    return ok(result.value.cursor);
  }

  private async collectFiles(first: unknown): Promise<Result<{ files: RemoteFile[]; cursor: string }>> {
    const files: RemoteFile[] = [];
    let page = first;
    for (;;) {
      if (!isRecord(page) || typeof page.cursor !== "string") {
        return err({ kind: "dropbox_unavailable" });
      }
      const entries = Array.isArray(page.entries) ? page.entries : [];
      for (const entry of entries) {
        const file = remoteFile(entry);
        if (file !== null) {
          files.push(file);
        }
      }
      if (page.has_more !== true) {
        return ok({ files, cursor: page.cursor });
      }
      const next = await this.rpc("/files/list_folder/continue", { cursor: page.cursor });
      const listed = rpcResult(next);
      if (!listed.ok) {
        return listed;
      }
      page = listed.value;
    }
  }

  private async rpc(path: string, body: unknown): Promise<RpcOutcome> {
    const token = await this.accessToken();
    if (!token.ok) {
      return token.error.kind === "dropbox_auth" ? { status: "auth" } : { status: "unavailable" };
    }
    try {
      const url = new URL(`${API}${path}`);
      url.searchParams.set("authorization", `Bearer ${token.value}`);
      url.searchParams.set("reject_cors_preflight", "true");
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": CORS_TYPE },
        body: body === null ? "" : JSON.stringify(body),
        referrerPolicy: "no-referrer",
        cache: "no-store",
      });
      if (response.status === 401) {
        return { status: "auth" };
      }
      if (response.status === 409) {
        return conflictStatus(await response.text());
      }
      if (!response.ok) {
        return { status: "unavailable" };
      }
      const text = await response.text();
      if (text === "") {
        return { status: "ok", value: undefined };
      }
      return { status: "ok", value: JSON.parse(text) as unknown };
    } catch {
      return { status: "unavailable" };
    }
  }
}

function rpcResult(outcome: RpcOutcome): Result<unknown> {
  if (outcome.status === "ok") {
    return ok(outcome.value);
  }
  if (outcome.status === "auth") {
    return err({ kind: "dropbox_auth" });
  }
  return err({ kind: "dropbox_unavailable" });
}

function conflictStatus(body: string): RpcOutcome {
  if (body.includes("reset")) {
    return { status: "reset" };
  }
  if (body.includes("not_found")) {
    return { status: "not_found" };
  }
  if (body.includes("conflict")) {
    return { status: "conflict" };
  }
  return { status: "unavailable" };
}

function contentUrl(path: string, arg: unknown, token: string): string {
  const url = new URL(`${CONTENT}${path}`);
  url.searchParams.set("arg", JSON.stringify(arg));
  url.searchParams.set("authorization", `Bearer ${token}`);
  url.searchParams.set("reject_cors_preflight", "true");
  return url.toString();
}

function writeMode(mode: UploadMode): unknown {
  if (mode.kind === "update") {
    return { ".tag": "update", update: mode.rev };
  }
  return mode.kind;
}

function rootPath(name: string): string {
  return `/${name}`;
}

function remoteFile(value: unknown): RemoteFile | null {
  if (!isRecord(value) || value[".tag"] === "folder" || value[".tag"] === "deleted") {
    return null;
  }
  if (typeof value.name !== "string" || !syncedRootName(value.name)) {
    return null;
  }
  if (typeof value.rev !== "string" || typeof value.content_hash !== "string") {
    return null;
  }
  if (typeof value.path_display === "string" && value.path_display.split("/").length > 2) {
    return null;
  }
  return { name: value.name, rev: value.rev, contentHash: value.content_hash };
}

export function syncedRootName(name: string): boolean {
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
  return name === SETTINGS_FILE || (name.endsWith(".md") && name.length > 3);
}

export function movieRootName(name: string): boolean {
  return syncedRootName(name) && name.endsWith(".md");
}

function remoteChange(value: unknown): RemoteChange | null {
  if (!isRecord(value)) {
    return null;
  }
  if (value[".tag"] === "deleted" && typeof value.name === "string" && syncedRootName(value.name)) {
    return { kind: "deleted", name: value.name };
  }
  const file = remoteFile(value);
  return file === null ? null : { kind: "file", file };
}

async function tokenRequest(body: URLSearchParams): Promise<Result<DropboxTokens>> {
  try {
    const response = await fetch(TOKEN, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      referrerPolicy: "no-referrer",
      cache: "no-store",
    });
    if (!response.ok) {
      return err({ kind: "dropbox_auth" });
    }
    const value: unknown = await response.json();
    if (!isRecord(value) || typeof value.access_token !== "string") {
      return err({ kind: "dropbox_auth" });
    }
    const refresh = typeof value.refresh_token === "string" ? value.refresh_token : "";
    const expiresIn = typeof value.expires_in === "number" ? value.expires_in : 14400;
    return ok({
      accessToken: value.access_token,
      refreshToken: refresh,
      expiresAt: Date.now() + expiresIn * 1000,
    });
  } catch {
    return err({ kind: "dropbox_unavailable" });
  }
}

async function pkceChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}

function randomUrl(bytes: number): string {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return base64Url(buffer);
}

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
