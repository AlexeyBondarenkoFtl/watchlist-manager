import type { MovieFilters, RarityFilter } from "$lib/api";

export type FilterKind = "watched" | "tag" | "rarity" | "rating";

export type ActiveFilter = {
  kind: FilterKind;
  value: string;
};

export type AppliedFilters = {
  watched: "any" | "yes" | "no";
  tag: string;
  rarity: string;
  rating: string;
};

export const filterKinds: { kind: FilterKind; label: string }[] = [
  { kind: "watched", label: "Статус" },
  { kind: "tag", label: "Тег" },
  { kind: "rarity", label: "Редкость" },
  { kind: "rating", label: "Оценка" },
];

export const scores = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

/** A shown score tag. The rating filter already lists these, so the tag list skips them. */
export function isScoreTag(tag: string): boolean {
  return scores.some((score) => tag === `${score}/10`);
}

export function plainTags(tags: string[]): string[] {
  return tags.filter((tag) => !isScoreTag(tag));
}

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
    rating: filters.find((item) => item.kind === "rating")?.value ?? "",
  };
}

export function filtersConstrain(filters: ActiveFilter[]): boolean {
  const applied = appliedFilters(filters);
  return applied.watched !== "any" || applied.tag !== "" || applied.rarity !== "" || applied.rating !== "";
}

export function toMovieFilters(applied: AppliedFilters, title: string): MovieFilters {
  return {
    watched: applied.watched === "yes" ? true : applied.watched === "no" ? false : undefined,
    tag: applied.tag || undefined,
    rarity: rarities.find((item) => item.id === applied.rarity)?.id,
    rated: ratingFilter(applied.rating),
    title: title || undefined,
  };
}

export function sameApplied(left: AppliedFilters, right: AppliedFilters): boolean {
  return (
    left.watched === right.watched &&
    left.tag === right.tag &&
    left.rarity === right.rarity &&
    left.rating === right.rating
  );
}

function ratingFilter(value: string): boolean | number | undefined {
  if (value === "" || value === "any") {
    return undefined;
  }
  if (value === "none") {
    return false;
  }
  const score = Number(value);
  if (scores.some((item) => item === score)) {
    return score;
  }
  return undefined;
}
