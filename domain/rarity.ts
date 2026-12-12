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

export function rarityRank(rarity: Rarity): number {
  return RANK.indexOf(rarity);
}

export function rarityFromCode(value: string): Rarity | null {
  for (const rarity of RANK) {
    if (rarity === value) {
      return rarity;
    }
  }
  return null;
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
  if (value <= 49) return "common";
  if (value <= 74) return "uncommon";
  if (value <= 89) return "rare";
  if (value <= 96) return "holo_rare";
  if (value <= 98) return "ultra_rare";
  return "secret_rare";
}
