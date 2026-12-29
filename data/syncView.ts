import { contentHash } from "./contentHash";
import type { DropboxRemote, RemoteFile } from "./dropbox";
import type { SyncState } from "./syncStore";
import type { DropboxActivity, DropboxLink, DropboxProblem } from "./syncedLibrary";

function pendingCount(state: SyncState): number {
  let pending = 0;
  for (const name of state.dirty) {
    if (state.conflicts[name] === undefined) {
      pending += 1;
    }
  }
  for (const name of Object.keys(state.removed)) {
    if (state.conflicts[name] === undefined) {
      pending += 1;
    }
  }
  return pending;
}

export function linkOf(
  state: SyncState,
  activity: DropboxActivity,
  problem: DropboxProblem | null,
): DropboxLink {
  if (state.tokens === null) {
    return {
      link: "off",
      choicePending: false,
      conflicts: [],
      activity: "idle",
      pending: 0,
      lastSyncedAt: null,
      problem: null,
    };
  }
  return {
    link: "on",
    choicePending: state.choicePending,
    conflicts: Object.values(state.conflicts).map((conflict) => ({
      name: conflict.name,
      localText: conflict.localText,
      remoteText: conflict.remoteText,
    })),
    activity,
    pending: pendingCount(state),
    lastSyncedAt: state.lastSyncedAt,
    problem,
  };
}

export async function sameMovieSets(
  local: Map<string, string>,
  remote: RemoteFile[],
  client: DropboxRemote,
): Promise<boolean> {
  if (local.size !== remote.length) {
    return false;
  }
  for (const file of remote) {
    const text = local.get(file.name);
    if (text === undefined) {
      return false;
    }
    if ((await contentHash(text)) !== file.contentHash) {
      const downloaded = await client.download(file.name);
      if (!downloaded.ok || downloaded.value === null || downloaded.value.text !== text) {
        return false;
      }
    }
  }
  return true;
}

export function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}
