import { api, type DropboxLink, type SyncReport } from "$lib/api";
import { hrefForTab, writeState, type Stamp, type Tab } from "$lib/place";

export async function finishDropboxReturn(
  search: string,
  stamp: Stamp,
  tab: Tab,
): Promise<DropboxLink> {
  const dropbox = await api.finishDropboxConnect(search);
  const clean = hrefForTab(tab, window.location.pathname, "");
  window.history.replaceState(writeState(stamp, window.history.state), "", clean);
  return dropbox;
}

export async function pullDropbox(): Promise<SyncReport | null> {
  try {
    return await api.syncDropbox();
  } catch {
    return null;
  }
}

export async function readDropbox(): Promise<DropboxLink | null> {
  try {
    return await api.dropboxStatus();
  } catch {
    // The widget keeps the last known Dropbox status if this read fails.
    return null;
  }
}

export function watchDropboxPage(handlers: {
  onReport: (report: SyncReport) => void;
  onStatus: () => void;
  onVisible: () => void;
  onHidden: () => void;
}): () => void {
  const stop = api.watchDropbox(handlers.onReport);
  const stopStatus = api.watchDropboxStatus(handlers.onStatus);
  const onVisibility = () => {
    if (document.visibilityState === "hidden") {
      handlers.onHidden();
      return;
    }
    handlers.onVisible();
  };
  window.addEventListener("focus", handlers.onVisible);
  window.addEventListener("online", handlers.onVisible);
  window.addEventListener("pagehide", handlers.onHidden);
  document.addEventListener("visibilitychange", onVisibility);
  return () => {
    stop();
    stopStatus();
    window.removeEventListener("focus", handlers.onVisible);
    window.removeEventListener("online", handlers.onVisible);
    window.removeEventListener("pagehide", handlers.onHidden);
    document.removeEventListener("visibilitychange", onVisibility);
  };
}
