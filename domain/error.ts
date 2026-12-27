export type DomainError =
  | { kind: "empty_title" }
  | { kind: "year_out_of_range" }
  | { kind: "score_out_of_range" }
  | { kind: "movie_not_found" }
  | { kind: "kinopoisk_key" }
  | { kind: "kinopoisk_quota" }
  | { kind: "kinopoisk_limit" }
  | { kind: "kinopoisk_unavailable" }
  | { kind: "fanart_key" }
  | { kind: "fanart_limit" }
  | { kind: "fanart_unavailable" }
  | { kind: "dropbox_auth" }
  | { kind: "dropbox_unavailable" }
  | { kind: "io" };

export type Result<T> = { ok: true; value: T } | { ok: false; error: DomainError };

export function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

export function err<T>(error: DomainError): Result<T> {
  return { ok: false, error };
}
