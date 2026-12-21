import type { MovieFilters, RarityFilter } from "$lib/api";

export type FilterKind = "watched" | "tag" | "rarity";

export type ActiveFilter = {
  kind: FilterKind;
  value: string;
};

export type AppliedFilters = {
  watched: "any" | "yes" | "no";
  tag: string;
  rarity: string;
};

export const filterKinds: { kind: FilterKind; label: string }[] = [
  { kind: "watched", label: "Статус" },
  { kind: "tag", label: "Тег" },
  { kind: "rarity", label: "Редкость" },
];

export const rarities: { id: RarityFilter; label: string }[] = [
  { id: "plain", label: "Без редкости" },
  { id: "common", label: "Обычная" },
  { id: "uncommon", label: "Необычная" },
  { id: "rare", label: "Редкая" },
  { id: "holo_rare", label: "Голографическая" },
  { id: "ultra_rare", label: "Ультраредкая" },
  { id: "secret_rare", label: "Секретная" },
];

export function defaultFilterValue(kind: FilterKind): string {
  return kind === "watched" ? "any" : "";
}

export function appliedFilters(filters: ActiveFilter[]): AppliedFilters {
  const watched = filters.find((item) => item.kind === "watched")?.value;
  return {
    watched: watched === "yes" || watched === "no" ? watched : "any",
    tag: filters.find((item) => item.kind === "tag")?.value ?? "",
    rarity: filters.find((item) => item.kind === "rarity")?.value ?? "",
  };
}

export function filtersConstrain(filters: ActiveFilter[]): boolean {
  const applied = appliedFilters(filters);
  return applied.watched !== "any" || applied.tag !== "" || applied.rarity !== "";
}

export function toMovieFilters(applied: AppliedFilters, title: string): MovieFilters {
  return {
    watched: applied.watched === "yes" ? true : applied.watched === "no" ? false : undefined,
    tag: applied.tag || undefined,
    rarity: rarities.find((item) => item.id === applied.rarity)?.id,
    title: title || undefined,
  };
}

export function sameApplied(left: AppliedFilters, right: AppliedFilters): boolean {
  return left.watched === right.watched && left.tag === right.tag && left.rarity === right.rarity;
}
