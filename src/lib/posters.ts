import { createContext } from "svelte";
import type { Movie } from "$lib/api";

export type PosterReport = {
  phase: "none" | "loading" | "shown" | "failed";
  source: "fanart" | "kinopoisk" | null;
  fanart: "off" | "missing" | "pending" | "shown" | "failed";
};

export type PosterView = PosterReport & { src: string | null };
type PosterMovie = Pick<Movie, "id" | "posterUrl" | "alternativePosterUrl">;
type Request = ReturnType<typeof posterRequest>;
type Entry = {
  users: number;
  view: PosterView;
  frozen: boolean;
  cancel?: () => void;
  retryAt?: number;
  retryTimer?: ReturnType<typeof setTimeout>;
};

export const [getPosters, setPosters] = createContext<ReturnType<typeof createPosters>>();

function posterUrl(value?: string): string | null {
  if (!value || !URL.canParse(value)) {
    return null;
  }
  const url = new URL(value);
  return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
}

export function posterRequest(movie: PosterMovie, enabled: boolean, generation: number) {
  const fanart = enabled ? posterUrl(movie.alternativePosterUrl) : null;
  const kinopoisk = posterUrl(movie.posterUrl);
  const key = JSON.stringify([generation, movie.id, enabled, fanart, kinopoisk]);
  return { key, id: movie.id, generation, enabled, fanart, kinopoisk };
}

// Several movies can reference the same file. Only the last observer can cancel its download.
function imageLoader() {
  type Listener = (loaded: boolean) => void;
  const pending = new Map<string, ReturnType<typeof download>>();

  function download(url: string) {
    const listeners = new Set<Listener>();
    const image = new Image();
    image.referrerPolicy = "no-referrer";
    const timer = setTimeout(() => finish(false), 8000);
    function finish(loaded: boolean) {
      if (pending.get(url)?.listeners !== listeners) {
        return;
      }
      pending.delete(url);
      clearTimeout(timer);
      image.onload = image.onerror = null;
      if (!loaded) {
        image.removeAttribute("src");
      }
      for (const notify of listeners) {
        notify(loaded);
      }
    }
    function decode() {
      image.onload = null;
      if (!image.naturalWidth) {
        finish(false);
        return;
      }
      image.decode().then(() => finish(true), () => finish(false));
    }
    image.onload = decode;
    image.onerror = () => finish(false);
    image.src = url;
    if (image.complete) {
      queueMicrotask(() => {
        if (image.onload) {
          decode();
        }
      });
    }
    return { listeners, finish };
  }

  return (url: string, listener: Listener) => {
    const task = pending.get(url) ?? download(url);
    pending.set(url, task);
    task.listeners.add(listener);
    return () => {
      task.listeners.delete(listener);
      if (!task.listeners.size) {
        task.finish(false);
      }
    };
  };
}

export function createPosters(
  views: Record<string, PosterView>,
  settings: () => { ready: boolean; enabled: boolean; generation: number },
) {
  const load = imageLoader();
  const entries = new Map<string, Entry>();
  const idle = new Set<string>();
  const cards = new WeakMap<Element, (visible: boolean) => void>();
  const observers = new Map<Element | null, IntersectionObserver>();

  function observe(node: Element, update: (visible: boolean) => void) {
    // The screen clips its children. A margin on the browser viewport cannot look past it.
    const root = node.closest(".screen");
    let observer = observers.get(root);
    if (!observer) {
      observer = new IntersectionObserver((changes) => {
        for (const change of changes) {
          cards.get(change.target)?.(change.isIntersecting);
        }
      }, { root, rootMargin: "300px 0px" });
      observers.set(root, observer);
    }
    cards.set(node, update);
    observer.observe(node);
    return () => {
      observer.unobserve(node);
      cards.delete(node);
    };
  }

  function request(movie: PosterMovie) {
    const { ready, enabled, generation } = settings();
    return ready ? posterRequest(movie, enabled, generation) : null;
  }

  function publish(key: string, entry: Entry, view: PosterView) {
    entry.view = view;
    if (!entry.frozen) {
      views[key] = view;
    }
  }

  // Keep both ends of the flight on the same frame even if a retry finishes mid-transition.
  function freeze(key: string) {
    const entry = entries.get(key);
    if (!entry?.view.src) {
      return;
    }
    entry.frozen = true;
    return () => {
      entry.frozen = false;
      if (entries.get(key) === entry) {
        views[key] = entry.view;
      }
    };
  }

  function scheduleRetry(input: Request, entry: Entry) {
    if (entry.retryAt === undefined || !entry.users || entry.retryTimer !== undefined) {
      return;
    }
    entry.retryTimer = setTimeout(() => {
      entry.retryTimer = undefined;
      entry.retryAt = undefined;
      start(input, entry, "fanart", true);
    }, Math.max(0, entry.retryAt - Date.now()));
  }

  function start(input: Request, entry: Entry, source: "fanart" | "kinopoisk", retry = false) {
    const { key, fanart, kinopoisk } = input;
    const url = input[source];
    if (!url) {
      return;
    }
    const status = source === "fanart" ? "pending" : fanart ? "failed" : input.enabled ? "missing" : "off";
    const previous = entry.view;
    const loading: PosterView = retry && previous.src
      ? { ...previous, fanart: "pending" }
      : { src: previous.src, phase: "loading", source, fanart: status };
    publish(key, entry, loading);
    const cancel = load(url, (loaded) => {
      entry.cancel = undefined;
      if (loaded) {
        publish(key, entry, { src: url, phase: "shown", source, fanart: source === "fanart" ? "shown" : status });
      } else if (retry) {
        // The retry shouldn't erase either a working fallback or the failure of both sources.
        publish(key, entry, previous);
      } else if (source === "fanart") {
        entry.retryAt = Date.now() + 30000;
        if (kinopoisk && kinopoisk !== fanart) {
          start(input, entry, "kinopoisk");
          return;
        }
        publish(key, entry, { src: null, phase: "failed", source, fanart: "failed" });
      } else {
        publish(key, entry, { src: null, phase: "failed", source, fanart: status });
      }
      scheduleRetry(input, entry);
    });
    entry.cancel = () => {
      cancel();
      if (retry) {
        entry.retryAt = Date.now();
        publish(key, entry, previous);
      }
    };
  }

  function watch(input: Request, previousSrc: string | null = null) {
    const { key, fanart, kinopoisk } = input;
    let entry = entries.get(key);
    if (!entry) {
      const view: PosterView = {
        phase: "none",
        src: fanart || kinopoisk ? previousSrc : null,
        source: null,
        fanart: input.enabled ? "missing" : "off",
      };
      entry = { view, users: 0, frozen: false };
      entries.set(key, entry);
      views[key] = view;
    }
    idle.delete(key);
    entry.users += 1;
    if (entry.users === 1) {
      if (entry.view.phase === "none" && (fanart || kinopoisk)) {
        start(input, entry, fanart ? "fanart" : "kinopoisk");
      } else if (entry.view.phase === "loading" && entry.view.source) {
        start(input, entry, entry.view.source);
      } else {
        scheduleRetry(input, entry);
      }
    }
    return () => {
      if (--entry.users > 0) {
        return;
      }
      clearTimeout(entry.retryTimer);
      entry.retryTimer = undefined;
      entry.cancel?.();
      entry.cancel = undefined;
      if (entry.view.phase === "loading" && entry.view.source === "fanart") {
        entries.delete(key);
        delete views[key];
        return;
      }
      // Bound the history of cards scrolled out of view. The browser owns the image bytes.
      idle.add(key);
      if (idle.size > 200) {
        const oldest = idle.values().next().value!;
        idle.delete(oldest);
        entries.delete(oldest);
        delete views[oldest];
      }
    };
  }

  return { views, request, watch, observe, freeze };
}
