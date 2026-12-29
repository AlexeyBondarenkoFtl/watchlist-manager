import type { Rarity } from "$lib/api";

export const rarityLabels: Record<Rarity, string> = {
  common: "Обычная",
  uncommon: "Необычная",
  rare: "Редкая",
  holo_rare: "Голо",
  ultra_rare: "Ультра",
  secret_rare: "Секрет",
};

export const rarityBands: { id: Rarity; label: string }[] = [
  { id: "common", label: rarityLabels.common },
  { id: "uncommon", label: rarityLabels.uncommon },
  { id: "rare", label: rarityLabels.rare },
  { id: "holo_rare", label: rarityLabels.holo_rare },
  { id: "ultra_rare", label: rarityLabels.ultra_rare },
  { id: "secret_rare", label: rarityLabels.secret_rare },
];
