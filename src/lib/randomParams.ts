export type RandomParamKind = "watched" | "yearFrom" | "yearTo" | "tag" | "rating" | "count";

export type RandomParam = {
  kind: RandomParamKind;
  value: string;
};

export const randomParamKinds: { kind: RandomParamKind; label: string }[] = [
  { kind: "watched", label: "Статус" },
  { kind: "yearFrom", label: "Год начиная с" },
  { kind: "yearTo", label: "Год до" },
  { kind: "tag", label: "Тег" },
  { kind: "rating", label: "Оценка" },
  { kind: "count", label: "Количество" },
];

export function defaultRandomParamValue(kind: RandomParamKind): string {
  if (kind === "watched") {
    return "no";
  }
  if (kind === "count") {
    return "3";
  }
  return "";
}

export function randomParamValue(params: RandomParam[], kind: RandomParamKind): string {
  return params.find((item) => item.kind === kind)?.value ?? defaultRandomParamValue(kind);
}
