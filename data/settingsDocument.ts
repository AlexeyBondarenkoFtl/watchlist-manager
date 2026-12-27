import type { FanartAccess, KinopoiskAccess } from "../domain/index";

export type SettingsDocument = {
  fields: Record<string, unknown>;
  kinopoisk: KinopoiskAccess | null;
  fanart: FanartAccess | null;
};

// Unknown keys stay in the document so a later setting is not discarded by a key edit.
export function parseSettingsDocument(text: string): SettingsDocument | null {
  let value: unknown;
  try {
    value = JSON.parse(text) as unknown;
  } catch {
    return null;
  }
  if (!isRecord(value)) {
    return null;
  }
  return {
    fields: { ...value },
    kinopoisk: kinopoiskField(value.kinopoisk),
    fanart: fanartField(value.fanart),
  };
}

export function renderSettingsDocument(
  current: SettingsDocument | null,
  kinopoisk: KinopoiskAccess | null,
  fanart: FanartAccess | null,
): string {
  const fields = current === null ? {} : { ...current.fields };
  if (kinopoisk === null) {
    delete fields.kinopoisk;
  } else {
    fields.kinopoisk = { key: kinopoisk.key, valid: kinopoisk.valid };
  }
  if (fanart === null) {
    delete fields.fanart;
  } else {
    fields.fanart = {
      key: fanart.key,
      valid: fanart.valid,
      alternativePosters: fanart.alternativePosters,
    };
  }
  return `${JSON.stringify(fields, null, 2)}\n`;
}

export function sameKinopoisk(left: KinopoiskAccess | null, right: KinopoiskAccess | null): boolean {
  if (left === null || right === null) {
    return left === right;
  }
  return left.key === right.key && left.valid === right.valid;
}

export function sameFanart(left: FanartAccess | null, right: FanartAccess | null): boolean {
  if (left === null || right === null) {
    return left === right;
  }
  return (
    left.key === right.key &&
    left.valid === right.valid &&
    left.alternativePosters === right.alternativePosters
  );
}

export function sameSettings(
  left: { kinopoisk: KinopoiskAccess | null; fanart: FanartAccess | null },
  right: { kinopoisk: KinopoiskAccess | null; fanart: FanartAccess | null },
): boolean {
  return sameKinopoisk(left.kinopoisk, right.kinopoisk) && sameFanart(left.fanart, right.fanart);
}

function kinopoiskField(value: unknown): KinopoiskAccess | null {
  if (!isRecord(value) || typeof value.key !== "string" || value.key === "") {
    return null;
  }
  return { key: value.key, valid: value.valid !== false };
}

function fanartField(value: unknown): FanartAccess | null {
  if (!isRecord(value)) {
    return null;
  }
  const key = typeof value.key === "string" ? value.key : "";
  const alternativePosters = value.alternativePosters === true;
  if (key === "" && !alternativePosters) {
    return null;
  }
  return { key, valid: key !== "" && value.valid !== false, alternativePosters };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
