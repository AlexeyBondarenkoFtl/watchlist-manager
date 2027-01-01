<script lang="ts">
  import ArrowDownAZ from "@lucide/svelte/icons/arrow-down-a-z";
  import CalendarDays from "@lucide/svelte/icons/calendar-days";
  import ListChecks from "@lucide/svelte/icons/list-checks";
  import Plus from "@lucide/svelte/icons/plus";
  import Search from "@lucide/svelte/icons/search";
  import SquareLibrary from "@lucide/svelte/icons/square-library";
  import SquareList from "@lucide/svelte/icons/square-list";
  import TagsIcon from "@lucide/svelte/icons/tags";
  import X from "@lucide/svelte/icons/x";
  import type { LucideIcon } from "@lucide/svelte";
  import { tick } from "svelte";
  import { api, ApiError, type Movie, type MovieSuggestion, type SortKey } from "$lib/api";
  import AddMovieDialog from "$lib/AddMovieDialog.svelte";
  import CardDialog from "$lib/CardDialog.svelte";
  import CollectionTab from "$lib/CollectionTab.svelte";
  import FilterBar from "$lib/FilterBar.svelte";
  import {
    appliedFilters,
    filtersConstrain,
    sameApplied,
    plainTags,
    toMovieFilters,
    type ActiveFilter,
    type AppliedFilters,
  } from "$lib/filters";
  import { readYearSuffix } from "$lib/finder";
  import KinopoiskMark from "$lib/KinopoiskMark.svelte";
  import { messageFor } from "$lib/messages";
  import type { Overlay } from "$lib/place";
  import Tags from "$lib/Tags.svelte";

  let {
    generation,
    posterRevision,
    shown = true,
    overlay = null,
    kinopoiskEnabled,
    oninvalidkey,
    onrate,
    onplace,
    onswap,
    onleave,
  }: {
    generation: number;
    posterRevision: number;
    shown?: boolean;
    overlay?: Overlay | null;
    kinopoiskEnabled: boolean;
    oninvalidkey: () => void;
    onrate: (movie: Movie) => void;
    onplace: (overlay: Overlay) => void;
    onswap: (overlay: Overlay) => void;
    onleave: () => void;
  } = $props();

  let movies = $state<Movie[]>([]);
  let collectionMovies = $state<Movie[]>([]);
  let warnings = $state<string[]>([]);
  let catalogTags = $state<string[]>([]);
  let total = $state(0);
  let watchedCount = $state(0);
  let filters = $state<ActiveFilter[]>([]);
  let error = $state<string | null>(null);
  let ready = $state(false);
  let sortKey = $state<SortKey>("year");
  let ascending = $state(true);
  let query = $state("");
  let formError = $state<string | null>(null);
  let saved = $state(false);
  let adding = $state(false);
  let view = $state<"list" | "collection">("list");
  let revision = $state(0);
  let menuOpen = $state(false);
  let active = $state(0);
  let remote = $state<MovieSuggestion[]>([]);
  let searchError = $state<string | null>(null);
  let searching = $state(false);
  let searched = $state(false);
  let dialogTitle = $state("");
  let dialogYear = $state("");
  let dialogPoster = $state<string | undefined>();
  let dialogSuggestion = $state<{ title: string; year: number | null; imdbId?: string; kinopoiskUrl?: string } | undefined>();
  let dialogWatched = $state(false);
  let dialogTags = $state("");
  let selected = $state<Movie | null>(null);
  let origin = $state<HTMLElement | null>(null);
  let collectionPatch = $state<{
    movie?: Movie;
    removedId?: string;
    watched?: { id: string; watched: boolean };
  } | null>(null);
  let collectionPatchStamp = $state(0);
  let listPick = $state<string | null>(null);
  let listPickStamp = $state(0);
  let collectionPickId = $state<string | null>(null);
  let collectionPick = $state(0);
  let finderRoot = $state<HTMLDivElement | null>(null);
  let tableWrap = $state<HTMLDivElement | null>(null);
  let panel = $state<HTMLElement | null>(null);
  let request = 0;
  let seenListPick = 0;
  let seenGeneration = -1;
  // svelte-ignore state_referenced_locally
  let seenShown = shown;

  // Kinopoisk copies a film heading as "# Title (Year)". Strip that mark
  // so the add dialog gets the title and the year, not the raw paste.
  const headingPrefix = /^#\s+/;
  // A trailing year in parentheses is the same release year as a bare token.
  const yearInParens = /^(.*\S)\s+\((\d{4})\)$/;
  // A trailing four-digit token is the release year for the add dialog.
  // The catalog search uses the title in front of it, so "Взвод 1964"
  // still finds a movie named "Взвод". A bare year stays in the search text,
  // and the catalog ranks releases by distance from that year.

  const finder = $derived(readFinder(query));
  const local = $derived(view === "collection" ? collectionMovies : movies);
  const suggestions = $derived<(Movie | MovieSuggestion)[]>(remote.length ? [...local, ...remote] : local);
  const kinopoiskQuery = $derived(kinopoiskEnabled && finder.search.length >= 3);
  const finderFooter = $derived(
    searching ? "searching" : searchError ? "error" : searched && suggestions.length === 0 ? "empty" : null,
  );
  let finderFooterView = $state<"searching" | "error" | "empty" | null>(null);
  const dialogOpen = $derived((shown && overlay?.kind === "add") || adding);
  const collectionIndex = $derived.by(() => {
    const movie = selected;
    return movie === null ? -1 : collectionMovies.findIndex((item) => item.id === movie.id);
  });
  const collectionNeighbors = $derived(
    overlay?.kind === "card" && overlay.source === "collection" && collectionMovies.length > 1,
  );
  const collectionPrev = $derived(
    collectionNeighbors && collectionIndex > 0 ? collectionMovies[collectionIndex - 1] : null,
  );
  const collectionNext = $derived(
    collectionNeighbors && collectionIndex >= 0 && collectionIndex < collectionMovies.length - 1
      ? collectionMovies[collectionIndex + 1]
      : null,
  );
  const listIndex = $derived.by(() => {
    const movie = selected;
    return movie === null ? -1 : movies.findIndex((item) => item.id === movie.id);
  });
  const listNeighbors = $derived(overlay?.kind === "card" && overlay.source === "list" && movies.length > 1);
  const listPrev = $derived(listNeighbors && listIndex > 0 ? movies[listIndex - 1] : null);
  const listNext = $derived(
    listNeighbors && listIndex >= 0 && listIndex < movies.length - 1 ? movies[listIndex + 1] : null,
  );
  const dialogPrev = $derived(listNeighbors ? listPrev : collectionPrev);
  const dialogNext = $derived(listNeighbors ? listNext : collectionNext);

  $effect(() => {
    const { search, year } = finder;
    searchError = null;
    if (!kinopoiskEnabled || !shown || !menuOpen || search.length < 3) {
      remote = [];
      searched = false;
      searching = false;
      return;
    }
    searching = true;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const results = await api.searchKinopoisk(search, year ? Number(year) : null, controller.signal);
        if (!controller.signal.aborted) {
          remote = results.slice(0, 5);
          searching = false;
          searched = true;
        }
      } catch (caught) {
        if (controller.signal.aborted) {
          return;
        }
        searching = false;
        remote = [];
        searched = true;
        const code = caught instanceof ApiError ? caught.code : "kinopoisk_unavailable";
        if (code === "kinopoisk_key") {
          oninvalidkey();
        } else {
          searchError = messageFor(code);
        }
      }
    }, 400);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  });

  $effect(() => {
    if (finderFooter) {
      finderFooterView = finderFooter;
    }
  });

  const columns: { key: SortKey; label: string; icon: LucideIcon; iconOnly?: boolean }[] = [
    { key: "watched", label: "Статус", icon: ListChecks, iconOnly: true },
    { key: "title", label: "Название", icon: ArrowDownAZ },
    { key: "year", label: "Год", icon: CalendarDays },
    { key: "tags", label: "Теги", icon: TagsIcon },
  ];

  function readFinder(raw: string): { typed: string; title: string; year: string; search: string } {
    const typed = raw.trim().replace(headingPrefix, "").trim();
    const parens = yearInParens.exec(typed);
    if (parens !== null) {
      const title = parens[1] ?? "";
      const year = parens[2] ?? "";
      if (title === "") {
        return { typed, title: typed, year: "", search: typed };
      }
      return { typed, title, year, search: title };
    }
    const matched = readYearSuffix(typed);
    if (matched === null) {
      return { typed, title: typed, year: "", search: typed };
    }
    return { typed, title: matched.title, year: matched.year, search: matched.title };
  }

  function optionId(index: number): string {
    return `finder-option-${index}`;
  }

  async function load(opened: number, key: SortKey, asc: boolean, applied: AppliedFilters, title: string) {
    const current = ++request;
    try {
      const list = await api.listMovies(key, asc, toMovieFilters(applied, title));
      if (
        current !== request ||
        opened !== generation ||
        key !== sortKey ||
        asc !== ascending ||
        !sameApplied(applied, appliedFilters(filters)) ||
        title !== finder.search
      ) {
        return;
      }
      movies = list.movies;
      warnings = list.warnings;
      catalogTags = plainTags(list.catalog_tags);
      total = list.total;
      watchedCount = list.watched_count;
      error = null;
      ready = true;
    } catch (caught) {
      if (current !== request || opened !== generation) {
        return;
      }
      movies = [];
      warnings = [];
      catalogTags = [];
      total = 0;
      watchedCount = 0;
      error = messageFor(caught instanceof ApiError ? caught.code : "io");
      ready = true;
    }
  }

  // The table stays current while the collection is on screen, so a switch
  // does not paint the previous rows and then replace them.
  $effect(() => {
    posterRevision;
    const opened = generation;
    const key = sortKey;
    const asc = ascending;
    const applied = appliedFilters(filters);
    const title = finder.search;
    const visible = shown;
    if (seenGeneration !== opened) {
      seenGeneration = opened;
      if (filters.length > 0) {
        filters = [];
        return;
      }
    }
    if (visible && !seenShown) {
      revision += 1;
    }
    seenShown = visible;
    if (!visible) {
      return;
    }
    void load(opened, key, asc, applied, title);
  });

  function screenOf(): HTMLElement | null {
    const node = panel;
    if (node === null) {
      return null;
    }
    const parent = node.closest(".screen");
    return parent instanceof HTMLElement ? parent : null;
  }

  function setView(next: "list" | "collection") {
    if (next === view) {
      return;
    }
    view = next;
  }

  // A modal card stays in the top layer. Close it when its screen is hidden,
  // so it does not sit over the next one. The rest of the draft stays.
  $effect(() => {
    if (!shown) {
      selected = null;
      origin = null;
      return;
    }
    if (overlay?.kind === "card" && overlay.source === "list" && view === "list") {
      selected = movies.find((movie) => movie.id === overlay.movieId) ?? (ready ? null : selected);
      origin = null;
      return;
    }
    if (overlay?.kind === "card" && overlay.source === "collection") {
      selected = collectionMovies.find((movie) => movie.id === overlay.movieId) ?? selected;
      return;
    }
    selected = null;
    origin = null;
  });

  $effect(() => {
    if (overlay?.kind === "card" && overlay.source === "collection" && view !== "collection") {
      view = "collection";
    }
  });

  $effect(() => {
    if (!dialogOpen) {
      dialogPoster = undefined;
      dialogSuggestion = undefined;
    }
  });

  $effect(() => {
    const count = 1 + suggestions.length;
    if (active > count - 1) {
      active = 0;
    }
  });

  $effect(() => {
    const root = finderRoot;
    const open = menuOpen && finder.typed !== "";
    if (!root || !open) {
      root?.style.removeProperty("--finder-space");
      return;
    }
    if (window.matchMedia("(max-width: 720px)").matches) {
      root.scrollIntoView({ block: "start" });
    }
    const fit = () => {
      const view = window.visualViewport;
      const field = root.querySelector(".finder-field");
      if (!view || !(field instanceof HTMLElement)) {
        return;
      }
      const space = view.offsetTop + view.height - field.getBoundingClientRect().bottom - 12;
      root.style.setProperty("--finder-space", `${Math.max(96, space)}px`);
    };
    fit();
    const viewport = window.visualViewport;
    viewport?.addEventListener("resize", fit);
    viewport?.addEventListener("scroll", fit);
    window.addEventListener("resize", fit);
    const scroller = screenOf();
    scroller?.addEventListener("scroll", fit, { passive: true });
    return () => {
      viewport?.removeEventListener("resize", fit);
      viewport?.removeEventListener("scroll", fit);
      window.removeEventListener("resize", fit);
      scroller?.removeEventListener("scroll", fit);
      root.style.removeProperty("--finder-space");
    };
  });

  $effect(() => {
    if (!menuOpen) {
      return;
    }
    const root = finderRoot;
    const close = (event: PointerEvent) => {
      if (root && event.target instanceof Node && root.contains(event.target)) {
        return;
      }
      menuOpen = false;
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  });

  $effect(() => {
    const stamp = listPickStamp;
    const id = listPick;
    const wrap = tableWrap;
    const mode = view;
    const listed = movies;
    if (stamp === 0 || id === null || stamp === seenListPick || mode !== "list" || wrap === null) {
      return;
    }
    if (!listed.some((movie) => movie.id === id)) {
      return;
    }
    const row = wrap.querySelector(`[data-id="${CSS.escape(id)}"]`);
    if (!(row instanceof HTMLElement)) {
      return;
    }
    seenListPick = stamp;
    row.scrollIntoView({ block: "nearest" });
  });

  function openRow(movie: Movie, event: MouseEvent) {
    const target = event.target;
    if (target instanceof Element && target.closest("input, button, a, label")) {
      return;
    }
    origin = null;
    selected = movie;
    onplace({ kind: "card", source: "list", movieId: movie.id });
  }

  function closeCard() {
    selected = null;
    origin = null;
    onleave();
  }

  function openCollectionCard(movie: Movie, button: HTMLElement) {
    origin = button;
    selected = movie;
    onplace({ kind: "card", source: "collection", movieId: movie.id });
  }

  function collectionOrigin(id: string): HTMLElement | null {
    const button = document.querySelector(`.card-grid [data-id="${CSS.escape(id)}"]`);
    return button instanceof HTMLElement ? button : null;
  }

  function listOrigin(id: string): HTMLElement | null {
    const row = tableWrap?.querySelector(`[data-id="${CSS.escape(id)}"]`);
    return row instanceof HTMLElement ? row : null;
  }

  function revealNode(node: HTMLElement): void {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    node.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
  }

  function stepDialog(movie: Movie) {
    if (overlay?.kind === "card" && overlay.source === "list") {
      const row = listOrigin(movie.id);
      if (row) {
        revealNode(row);
      }
      origin = null;
      selected = movie;
      onswap({ kind: "card", source: "list", movieId: movie.id });
      return;
    }
    const button = collectionOrigin(movie.id);
    if (button) {
      origin = button;
      revealNode(button);
    }
    selected = movie;
    onswap({ kind: "card", source: "collection", movieId: movie.id });
  }

  function patchCollection(next: {
    movie?: Movie;
    removedId?: string;
    watched?: { id: string; watched: boolean };
  }) {
    collectionPatch = next;
    collectionPatchStamp += 1;
  }

  function chooseSort(key: SortKey) {
    if (sortKey === key) {
      ascending = !ascending;
    } else {
      sortKey = key;
      ascending = true;
    }
  }

  function replace(id: string, watched: boolean) {
    movies = movies.map((item) => (item.id === id ? { ...item, watched } : item));
    collectionMovies = collectionMovies.map((item) => (item.id === id ? { ...item, watched } : item));
    if (selected?.id === id) {
      selected = { ...selected, watched };
    }
  }

  function adopt(updated: Movie) {
    movies = movies.map((item) => (item.id === updated.id ? updated : item));
    collectionMovies = collectionMovies.map((item) => (item.id === updated.id ? updated : item));
    if (selected?.id === updated.id) {
      selected = updated;
    }
    patchCollection({ movie: updated });
  }

  function filmCount(count: number): string {
    const mod10 = count % 10;
    const mod100 = count % 100;
    if (mod10 === 1 && mod100 !== 11) {
      return `${count} фильм`;
    }
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
      return `${count} фильма`;
    }
    return `${count} фильмов`;
  }

  function forget(movie: Movie) {
    movies = movies.filter((item) => item.id !== movie.id);
    collectionMovies = collectionMovies.filter((item) => item.id !== movie.id);
    total = Math.max(0, total - 1);
    if (movie.watched) {
      watchedCount = Math.max(0, watchedCount - 1);
    }
    if (selected?.id === movie.id) {
      selected = null;
      origin = null;
      onleave();
    }
    patchCollection({ removedId: movie.id });
  }

  async function toggle(movie: Movie, watched: boolean) {
    const previous = movie.watched;
    replace(movie.id, watched);
    if (previous !== watched) {
      watchedCount = Math.max(0, watchedCount + (watched ? 1 : -1));
    }
    patchCollection({ watched: { id: movie.id, watched } });
    try {
      const updated = await api.setWatched(movie.id, watched);
      movies = movies.map((item) => (item.id === updated.id ? updated : item));
      collectionMovies = collectionMovies.map((item) => (item.id === updated.id ? updated : item));
      if (selected?.id === updated.id) {
        selected = updated;
      }
      patchCollection({ movie: updated });
      error = null;
    } catch (caught) {
      replace(movie.id, previous);
      if (previous !== watched) {
        watchedCount = Math.max(0, watchedCount + (previous ? 1 : -1));
      }
      patchCollection({ watched: { id: movie.id, watched: previous } });
      error = messageFor(caught instanceof ApiError ? caught.code : "io");
    }
  }

  function takeCollection(listed: Movie[]) {
    collectionMovies = listed;
  }

  function onInput(event: Event & { currentTarget: HTMLInputElement }) {
    saved = false;
    listPick = null;
    active = 0;
    menuOpen = event.currentTarget.value.trim() !== "";
  }

  function onFocus() {
    if (query.trim() !== "") {
      menuOpen = true;
    }
  }

  function clearQuery() {
    query = "";
    menuOpen = false;
    listPick = null;
    active = 0;
    saved = false;
  }

  function reveal(index: number) {
    void tick().then(() => {
      document.getElementById(optionId(index))?.scrollIntoView({ block: "nearest" });
    });
  }

  function onFinderKey(event: KeyboardEvent) {
    if (event.key === "Escape") {
      if (menuOpen) {
        event.preventDefault();
        menuOpen = false;
      }
      return;
    }
    if (finder.typed === "") {
      return;
    }
    const count = 1 + suggestions.length;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!menuOpen) {
        menuOpen = true;
        active = 0;
        reveal(0);
        return;
      }
      active = (active + 1) % count;
      reveal(active);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!menuOpen) {
        menuOpen = true;
        active = count - 1;
        reveal(active);
        return;
      }
      active = (active - 1 + count) % count;
      reveal(active);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      choose(menuOpen ? active : 0);
    }
  }

  function choose(index: number) {
    if (index === 0) {
      openAdd();
      return;
    }
    const movie = suggestions[index - 1];
    if (movie === undefined) {
      return;
    }
    if (!("id" in movie)) {
      openAdd(movie);
      return;
    }
    menuOpen = false;
    if (view === "collection") {
      collectionPickId = movie.id;
      collectionPick += 1;
      return;
    }
    listPick = movie.id;
    listPickStamp += 1;
  }

  function openAdd(suggestion?: MovieSuggestion) {
    menuOpen = false;
    const field = finderRoot?.querySelector("input");
    if (field instanceof HTMLInputElement) {
      field.blur();
    }
    dialogTitle = suggestion?.title ?? finder.title;
    dialogYear = suggestion ? String(suggestion.year ?? "") : finder.year;
    dialogPoster = suggestion?.posterUrl;
    dialogSuggestion = suggestion
      ? { title: suggestion.title, year: suggestion.year, imdbId: suggestion.imdbId, kinopoiskUrl: suggestion.kinopoiskUrl }
      : undefined;
    dialogWatched = false;
    dialogTags = "";
    formError = null;
    saved = false;
    onplace({ kind: "add" });
  }

  async function confirmAdd(draft: { title: string; year: string; watched: boolean; tags: string }) {
    if (adding) {
      return;
    }
    saved = false;
    if (draft.title.trim() === "") {
      formError = messageFor("empty_title");
      return;
    }
    const yearText = draft.year.trim();
    const parsedYear = Number(yearText);
    if (yearText === "" || !Number.isInteger(parsedYear)) {
      formError = "Введите год.";
      return;
    }
    adding = true;
    try {
      await api.addMovie(
        {
          title: draft.title,
          year: parsedYear,
          posterUrl: dialogPoster,
          watched: draft.watched,
          tags: draft.tags.split(","),
        },
        dialogSuggestion,
      );
      query = "";
      menuOpen = false;
      dialogPoster = undefined;
      dialogSuggestion = undefined;
      onleave();
      formError = null;
      saved = true;
      listPick = null;
      if (view === "collection") {
        revision += 1;
      }
    } catch (caught) {
      formError = messageFor(caught instanceof ApiError ? caught.code : "io");
    } finally {
      adding = false;
    }
  }

  function closeAdd() {
    if (adding) {
      return;
    }
    dialogPoster = undefined;
    dialogSuggestion = undefined;
    onleave();
  }
</script>

<section class="panel" class:collection={view === "collection"} bind:this={panel}>
  <div class="list-head">
    <h2>Фильмы</h2>
    {#if ready && total > 0}
      <p class="list-count">{filmCount(total)} · {watchedCount} просмотрено</p>
    {/if}
  </div>
  <div class="finder" bind:this={finderRoot}>
    <div class="finder-field">
      <Search class="icon" aria-hidden="true" />
      <input
        bind:value={query}
        type="text"
        role="combobox"
        aria-expanded={menuOpen}
        aria-controls="finder-list"
        aria-activedescendant={menuOpen ? optionId(active) : undefined}
        aria-autocomplete="list"
        aria-busy={searching}
        aria-label="Поиск/Добавить"
        autocomplete="off"
        placeholder="Поиск/Добавить"
        oninput={onInput}
        onfocus={onFocus}
        onkeydown={onFinderKey}
      />
      {#if query !== ""}
        <button
          class="finder-clear"
          type="button"
          aria-label="Очистить"
          onmousedown={(event) => event.preventDefault()}
          onclick={clearQuery}
        >
          <X class="icon" aria-hidden="true" />
        </button>
      {/if}
    </div>
    {#if menuOpen && finder.typed !== ""}
      <div class="finder-drop">
        <div class="finder-panel">
          <div class="finder-list" id="finder-list" role="listbox">
            <button
              id={optionId(0)}
              type="button"
              role="option"
              tabindex={-1}
              aria-selected={active === 0}
              class:is-active={active === 0}
              onmousedown={(event) => event.preventDefault()}
              onclick={() => choose(0)}
            >
              <Plus class="icon" aria-hidden="true" />
              <span class="finder-title">Добавить фильм «{finder.year === "" ? finder.title : `${finder.title} ${finder.year}`}»?</span>
            </button>
            {#each suggestions as movie, index ("id" in movie ? movie.id : `kinopoisk-${index}`)}
              <button
                id={optionId(index + 1)}
                type="button"
                role="option"
                tabindex={-1}
                aria-selected={active === index + 1}
                class:is-active={active === index + 1}
                onmousedown={(event) => event.preventDefault()}
                onclick={() => choose(index + 1)}
              >
                {#if !("id" in movie)}
                  <span class="finder-kinopoisk">Кинопоиск</span>
                {/if}
                <span class="finder-title">{movie.title}</span>
                {#if movie.year !== null}
                  <span class="finder-year">{movie.year}</span>
                {/if}
              </button>
            {/each}
          </div>
          {#if kinopoiskEnabled}
            <div
              class="finder-status-slot"
              class:is-open={kinopoiskQuery && finderFooter !== null}
              aria-hidden={!(kinopoiskQuery && finderFooter !== null)}
            >
              <div class="finder-status-inner">
                {#if finderFooterView}
                  <p class="finder-status" role="status">
                    <KinopoiskMark
                      class={finderFooterView === "searching" ? "icon finder-status-mark" : "icon"}
                    />
                    {#if finderFooterView === "searching"}
                      <span>Ищем на Кинопоиске</span>
                    {:else if finderFooterView === "error"}
                      <span>{searchError}</span>
                    {:else}
                      <span>Ничего не нашли (</span>
                    {/if}
                  </p>
                {/if}
              </div>
            </div>
          {/if}
        </div>
      </div>
    {/if}
  </div>
  {#if saved}
    <p class="status">Фильм добавлен.</p>
  {/if}
  <div class="view-modes" role="group" aria-label="Режим показа">
    <button type="button" aria-pressed={view === "list"} onclick={() => setView("list")}>
      <SquareList class="icon" aria-hidden="true" />
      Список
    </button>
    <button
      type="button"
      aria-pressed={view === "collection"}
      onclick={() => setView("collection")}
    >
      <SquareLibrary class="icon" aria-hidden="true" />
      Коллекция
    </button>
  </div>
  <div class="list-pane" hidden={view !== "list"} inert={view !== "list" ? true : undefined}>
    <FilterBar
      {filters}
      tags={catalogTags}
      scope="list"
      active={view === "list"}
      onchange={(next) => (filters = next)}
    />
    {#if !ready}
      <p class="muted">Загрузка…</p>
    {:else}
      {#if error}
        <p class="banner">{error}</p>
      {/if}
      {#if movies.length === 0 && warnings.length === 0}
        {#if !error}
          <p class="empty">
            {#if filtersConstrain(filters)}
              Нет фильмов по этим параметрам.
            {:else if finder.search !== "" || total > 0}
              Ничего не найдено.
            {:else}
              В этой папке пока нет фильмов.
            {/if}
          </p>
        {/if}
      {:else}
        <div class="table-wrap" bind:this={tableWrap}>
          <table>
            <thead>
              <tr>
                {#each columns as column}
                  {@const Icon = column.icon}
                  <th
                    class:cell-status={column.iconOnly}
                    aria-sort={sortKey === column.key ? (ascending ? "ascending" : "descending") : "none"}
                  >
                    <button
                      type="button"
                      aria-label={column.iconOnly ? column.label : undefined}
                      onclick={() => chooseSort(column.key)}
                    >
                      <Icon class="icon" aria-hidden="true" />
                      {#if column.iconOnly}
                        <span class="sort-name">{column.label}</span>
                      {:else}
                        {column.label}
                      {/if}
                      <span class="sort-mark" aria-hidden="true"
                        >{sortKey === column.key ? (ascending ? "↑" : "↓") : ""}</span
                      >
                    </button>
                  </th>
                {/each}
              </tr>
            </thead>
            <tbody>
              {#each movies as movie (movie.id)}
                <tr
                  data-id={movie.id}
                  class:is-picked={movie.id === listPick}
                  onclick={(event) => openRow(movie, event)}
                >
                  <td class="cell-status">
                    <label class="watch-hit">
                      <input
                        type="checkbox"
                        checked={movie.watched}
                        aria-label={`Просмотрен: ${movie.title}`}
                        onclick={(event) => toggle(movie, event.currentTarget.checked)}
                      />
                    </label>
                  </td>
                  <td class="cell-title">{movie.title}</td>
                  <td class="cell-year">{movie.year ?? "—"}</td>
                  <td class="cell-tags">
                    {#if movie.tags.length > 0}
                      <Tags tags={movie.tags} />
                    {/if}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
        {#if warnings.length > 0}
          <ul class="warnings">
            {#each warnings as warning}
              <li>Не удалось прочитать {warning}</li>
            {/each}
          </ul>
        {/if}
      {/if}
    {/if}
  </div>
  <div hidden={view !== "collection"} inert={view !== "collection" ? true : undefined}>
    <CollectionTab
      {generation}
      revision={revision + posterRevision}
      titleQuery={finder.search}
      {filters}
      tags={catalogTags}
      pickedId={collectionPickId}
      pickStamp={collectionPick}
      patch={collectionPatch}
      patchStamp={collectionPatchStamp}
      onmovies={takeCollection}
      onchange={(next) => (filters = next)}
      onopen={openCollectionCard}
      active={shown && view === "collection"}
    />
  </div>
  <CardDialog
    movie={selected}
    {origin}
    prev={dialogPrev}
    next={dialogNext}
    onclose={closeCard}
    onwatched={(movie, watched) => void toggle(movie, watched)}
    onrevised={adopt}
    ondeleted={forget}
    onstep={stepDialog}
    {onrate}
  />
  <AddMovieDialog
    bind:title={dialogTitle}
    bind:year={dialogYear}
    bind:watched={dialogWatched}
    bind:tags={dialogTags}
    open={dialogOpen}
    error={formError}
    busy={adding}
    onsubmit={(draft) => void confirmAdd(draft)}
    oncancel={closeAdd}
  />
</section>
