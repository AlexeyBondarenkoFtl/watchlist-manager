import { err, ok, type AlternativePosterLookup, type Result } from "../domain/index";

export class Fanart implements AlternativePosterLookup {
  constructor(private readonly key: string, private readonly signal?: AbortSignal) {}

  async validate(): Promise<Result<void>> {
    const response = await this.request("550");
    if (!response.ok && response.error.kind === "fanart_key") {
      return response;
    }
    // A missing probe movie still proves the key was accepted.
    if (!response.ok && response.error.kind === "fanart_unavailable") {
      return response;
    }
    if (!response.ok && response.error.kind === "fanart_limit") {
      return response;
    }
    return ok(undefined);
  }

  async posterFor(imdbId: string): Promise<Result<string | null>> {
    const response = await this.request(imdbId, "imdb");
    if (!response.ok) {
      return response;
    }
    if (response.value === null) {
      return ok(null);
    }
    return ok(posterOf(response.value.movieposter));
  }

  private async request(
    id: string,
    source?: "imdb",
  ): Promise<Result<Record<string, unknown> | null>> {
    const params = new URLSearchParams({ api_key: this.key });
    if (source) {
      params.set("source", source);
    }
    const timeout = AbortSignal.timeout(10000);
    try {
      const response = await fetch(`https://webservice.fanart.tv/v3.2/movies/${encodeURIComponent(id)}?${params}`, {
        headers: { Accept: "application/json" },
        signal: this.signal ? AbortSignal.any([this.signal, timeout]) : timeout,
        referrerPolicy: "no-referrer",
        cache: "no-store",
      });
      if (response.status === 401 || response.status === 403) {
        return err({ kind: "fanart_key" });
      }
      if (response.status === 429) {
        return err({ kind: "fanart_limit" });
      }
      if (response.status === 404) {
        return ok(null);
      }
      if (!response.ok) {
        return err({ kind: "fanart_unavailable" });
      }
      const body: unknown = await response.json();
      return isRecord(body) ? ok(body) : err({ kind: "fanart_unavailable" });
    } catch (caught) {
      // A user cancel must stay distinct from a timeout or a dropped network.
      if (this.signal?.aborted) {
        throw caught;
      }
      return err({ kind: "fanart_unavailable" });
    }
  }
}

function posterOf(value: unknown): string | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const posters: { url: string; lang: string; likes: number }[] = [];
  for (const item of value) {
    if (!isRecord(item) || typeof item.url !== "string" || !/^https:\/\//i.test(item.url)) {
      continue;
    }
    posters.push({
      url: item.url,
      lang: typeof item.lang === "string" ? item.lang : "",
      likes: likesOf(item.likes),
    });
  }
  const ranked = ["ru", "en", "00"];
  for (const lang of ranked) {
    const chosen = bestOf(posters.filter((poster) => poster.lang === lang));
    if (chosen) {
      return chosen;
    }
  }
  return bestOf(posters);
}

function bestOf(posters: { url: string; likes: number }[]): string | null {
  let best: { url: string; likes: number } | null = null;
  for (const poster of posters) {
    if (best === null || poster.likes > best.likes) {
      best = poster;
    }
  }
  return best?.url ?? null;
}

function likesOf(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && /^\d+$/.test(value)) {
    return Number(value);
  }
  return 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
