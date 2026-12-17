/** A card face derived from the title and year. It is not stored on the movie. */
export type CardFace = {
  rarity: Rarity;
  /** 0..3. Shifts the texture of this rarity and does not create another level. */
  pattern: number;
};

/** Visual level of a card. Order is common through secret, lowest rank first. */
export type Rarity =
  | "common"
  | "uncommon"
  | "rare"
  | "holo_rare"
  | "ultra_rare"
  | "secret_rare";

const RANK: readonly Rarity[] = [
  "common",
  "uncommon",
  "rare",
  "holo_rare",
  "ultra_rare",
  "secret_rare",
];

/** A face the user stored. `random` is the title-and-year band, not a seventh level. */
export type StoredRarity = Rarity | "random";

export type FaceSource = "plain" | "random" | "chosen";

/** `plain` is the card with no rarity. `null` on a query still means the filter is off. */
export type RarityFilter = Rarity | "plain";

export type ShownFace = {
  rarity: Rarity | null;
  pattern: number;
  source: FaceSource;
};

export function rarityRank(rarity: Rarity): number {
  return RANK.indexOf(rarity);
}

/**
 * No score is always a plain card, even when a rarity is already stored.
 * A score with no stored rarity is plain too. `random` uses the same bands as `cardFace`.
 */
export function shownFace(
  title: string,
  year: number | null,
  rated: boolean,
  stored: StoredRarity | null,
): ShownFace {
  const hash = cardFace(title, year);
  if (!rated || stored === null) {
    return { rarity: null, pattern: hash.pattern, source: "plain" };
  }
  if (stored === "random") {
    return { rarity: hash.rarity, pattern: hash.pattern, source: "random" };
  }
  return { rarity: stored, pattern: hash.pattern, source: "chosen" };
}

/** Plain sits below common. The other levels keep their stored order. */
export function shownRank(
  title: string,
  year: number | null,
  rated: boolean,
  stored: StoredRarity | null,
): number {
  const face = shownFace(title, year, rated, stored);
  if (face.rarity === null) {
    return -1;
  }
  return rarityRank(face.rarity);
}

export function rarityFromCode(value: string): Rarity | null {
  for (const rarity of RANK) {
    if (rarity === value) {
      return rarity;
    }
  }
  return null;
}

/** Inclusive last hash bucket of each band. 0..99 covers every film. */
const BANDS: readonly { rarity: Rarity; last: number }[] = [
  { rarity: "common", last: 49 },
  { rarity: "uncommon", last: 74 },
  { rarity: "rare", last: 89 },
  { rarity: "holo_rare", last: 96 },
  { rarity: "ultra_rare", last: 98 },
  { rarity: "secret_rare", last: 99 },
];

/**
 * Films out of 100 that land on this rarity.
 * The count is the width of the same band `rarityBand` uses.
 */
export function rarityShare(rarity: Rarity): number {
  let start = 0;
  for (const band of BANDS) {
    const width = band.last - start + 1;
    if (band.rarity === rarity) {
      return width;
    }
    start = band.last + 1;
  }
  return 0;
}

/** The same title and year always return the same face. Tags and watched do not enter the key. */
export function cardFace(title: string, year: number | null): CardFace {
  const hash = fnv1a32(utf8(faceKey(title, year)));
  return {
    rarity: rarityBand(hash % 100),
    pattern: (hash >>> 8) % 4,
  };
}

/** The face key is hashed as UTF-8, the same bytes the previous hasher used. */
function utf8(text: string): Uint8Array {
  const bytes: number[] = [];
  for (const character of text) {
    const code = character.codePointAt(0);
    if (code === undefined) {
      continue;
    }
    if (code <= 0x7f) {
      bytes.push(code);
    } else if (code <= 0x7ff) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code <= 0xffff) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return Uint8Array.from(bytes);
}

/**
 * A missing year stays in the key as an empty field, so the face is stable
 * and does not collide with a film that has a year.
 */
function faceKey(title: string, year: number | null): string {
  const normalized = normalizeTitle(title);
  if (year === null) {
    return `${normalized}:`;
  }
  return `${normalized}:${year}`;
}

function normalizeTitle(title: string): string {
  return title.split(/\s/u).filter((part) => part !== "").join(" ").toLowerCase();
}

/** FNV-1a 32-bit over the UTF-8 key. `DefaultHasher` is seeded per process. */
function fnv1a32(bytes: Uint8Array): number {
  let hash = 2_166_136_261;
  for (const byte of bytes) {
    hash ^= byte;
    hash = Math.imul(hash, 16_777_619);
  }
  return hash >>> 0;
}

function rarityBand(value: number): Rarity {
  for (const band of BANDS) {
    if (value <= band.last) {
      return band.rarity;
    }
  }
  return "secret_rare";
}
