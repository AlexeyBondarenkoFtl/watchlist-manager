export type Tab = "list" | "random" | "rate" | "stats";

export type CardSource = "list" | "collection" | "random" | "rate";

export type SettingsSection = "library" | "sync" | "integrations";

export type Overlay =
  | { kind: "card"; source: CardSource; movieId: string }
  | { kind: "add" }
  | { kind: "settings"; section: SettingsSection; pane: boolean }
  | { kind: "import"; step: 1 | 2 | 3 }
  | { kind: "wipe" };

export type Place = {
  tab: Tab;
  overlay: Overlay | null;
};

export type Stamp = {
  seq: number;
  depth: number;
  place: Place;
};

const tabs: Tab[] = ["list", "random", "rate", "stats"];
const sources: CardSource[] = ["list", "collection", "random", "rate"];
const sections: SettingsSection[] = ["library", "sync", "integrations"];

const hashes: Record<Tab, string> = {
  list: "#/movies",
  random: "#/random",
  rate: "#/rate",
  stats: "#/stats",
};

export function tabPlace(tab: Tab): Place {
  return { tab, overlay: null };
}

export function hashForTab(tab: Tab): string {
  return hashes[tab];
}

export function tabFromHash(hash: string): Tab {
  const path = hash.replace(/^#/, "");
  if (path === "/random") {
    return "random";
  }
  if (path === "/rate") {
    return "rate";
  }
  if (path === "/stats") {
    return "stats";
  }
  return "list";
}

export function hrefForTab(tab: Tab, path: string, search: string): string {
  return `${path}${search}${hashForTab(tab)}`;
}

export function readPlace(hash: string, state: unknown): Place {
  const stamp = readStamp(state);
  if (stamp !== null) {
    return stamp.place;
  }
  return tabPlace(tabFromHash(hash));
}

export function readStamp(state: unknown): Stamp | null {
  if (state === null || typeof state !== "object") {
    return null;
  }
  const held = "watchlist" in state ? state.watchlist : null;
  if (held === null || typeof held !== "object") {
    return null;
  }
  if (!("seq" in held) || !("depth" in held) || !("place" in held)) {
    return null;
  }
  if (typeof held.seq !== "number" || typeof held.depth !== "number") {
    return null;
  }
  const place = readPlaceValue(held.place);
  if (place === null) {
    return null;
  }
  return { seq: held.seq, depth: held.depth, place };
}

export function writeState(stamp: Stamp, current: unknown): { watchlist: Stamp } & Record<string, unknown> {
  const base = current !== null && typeof current === "object" ? { ...(current as Record<string, unknown>) } : {};
  return { ...base, watchlist: stamp };
}

export function samePlace(left: Place, right: Place): boolean {
  return left.tab === right.tab && sameOverlay(left.overlay, right.overlay);
}

function sameOverlay(left: Overlay | null, right: Overlay | null): boolean {
  if (left === null || right === null) {
    return left === right;
  }
  if (left.kind !== right.kind) {
    return false;
  }
  if (left.kind === "card" && right.kind === "card") {
    return left.source === right.source && left.movieId === right.movieId;
  }
  if (left.kind === "settings" && right.kind === "settings") {
    return left.section === right.section && left.pane === right.pane;
  }
  if (left.kind === "import" && right.kind === "import") {
    return left.step === right.step;
  }
  return true;
}

function readPlaceValue(value: unknown): Place | null {
  if (value === null || typeof value !== "object") {
    return null;
  }
  if (!("tab" in value) || !("overlay" in value) || !isTab(value.tab)) {
    return null;
  }
  const overlay = readOverlay(value.overlay);
  if (overlay === undefined) {
    return null;
  }
  return { tab: value.tab, overlay };
}

function readOverlay(value: unknown): Overlay | null | undefined {
  if (value === null) {
    return null;
  }
  if (value === undefined || typeof value !== "object" || !("kind" in value) || typeof value.kind !== "string") {
    return undefined;
  }
  if (value.kind === "add") {
    return { kind: "add" };
  }
  if (value.kind === "wipe") {
    return { kind: "wipe" };
  }
  if (value.kind === "card") {
    if (!("source" in value) || !("movieId" in value) || !isSource(value.source) || typeof value.movieId !== "string") {
      return undefined;
    }
    return { kind: "card", source: value.source, movieId: value.movieId };
  }
  if (value.kind === "settings") {
    if (
      !("section" in value) ||
      !("pane" in value) ||
      !isSection(value.section) ||
      typeof value.pane !== "boolean"
    ) {
      return undefined;
    }
    return { kind: "settings", section: value.section, pane: value.pane };
  }
  if (value.kind === "import") {
    if (!("step" in value) || (value.step !== 1 && value.step !== 2 && value.step !== 3)) {
      return undefined;
    }
    return { kind: "import", step: value.step };
  }
  return undefined;
}

function isTab(value: unknown): value is Tab {
  return typeof value === "string" && tabs.some((tab) => tab === value);
}

function isSource(value: unknown): value is CardSource {
  return typeof value === "string" && sources.some((source) => source === value);
}

function isSection(value: unknown): value is SettingsSection {
  return typeof value === "string" && sections.some((section) => section === value);
}
