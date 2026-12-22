<script lang="ts">
  import Calendar from "@lucide/svelte/icons/calendar";
  import Dices from "@lucide/svelte/icons/dices";
  import Eraser from "@lucide/svelte/icons/eraser";
  import Eye from "@lucide/svelte/icons/eye";
  import Search from "@lucide/svelte/icons/search";
  import Settings from "@lucide/svelte/icons/settings";
  import Star from "@lucide/svelte/icons/star";
  import TagsIcon from "@lucide/svelte/icons/tags";
  import X from "@lucide/svelte/icons/x";
  import { tick } from "svelte";
  import { api, ApiError, type Movie, type Rarity, type StoredRarity } from "$lib/api";
  import CardDialog from "$lib/CardDialog.svelte";
  import { messageFor } from "$lib/messages";
  import MovieCard from "$lib/MovieCard.svelte";
  import RarityMark from "$lib/RarityMark.svelte";

  let {
    generation,
    shown: screenShown = true,
    ratePick = null,
    rateStamp = 0,
  }: {
    generation: number;
    shown?: boolean;
    ratePick?: Movie | null;
    rateStamp?: number;
  } = $props();

  const scores = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

  // Widths are the score buttons each rarity covers. They must partition 1..10.
  const bands: { id: Rarity; label: string; from: number; to: number }[] = [
    { id: "common", label: "Обычная", from: 1, to: 4 },
    { id: "uncommon", label: "Необычная", from: 5, to: 6 },
    { id: "rare", label: "Редкая", from: 7, to: 7 },
    { id: "holo_rare", label: "Голо", from: 8, to: 8 },
    { id: "ultra_rare", label: "Ультра", from: 9, to: 9 },
    { id: "secret_rare", label: "Секрет", from: 10, to: 10 },
  ];

  // A trailing four-digit token is the release year, as in the list search,
  // so "Взвод 1964" still finds a movie named "Взвод".
  const yearSuffix = /^(.*\S)\s+(\d{4})$/;

  let query = $state("");
  let menuOpen = $state(false);
  let active = $state(0);
  let suggestions = $state<Movie[]>([]);
  let catalogTags = $state<string[]>([]);
  let finderRoot = $state<HTMLDivElement | null>(null);
  let gearRoot = $state<HTMLDivElement | null>(null);
  let gearOpen = $state(false);
  let helpRoot = $state<HTMLSpanElement | null>(null);
  let tipOpen = $state(false);

  let watched = $state(false);
  let rated = $state(false);
  let yearFrom = $state("");
  let yearExact = $state("");
  let yearTo = $state("");
  let tag = $state("");

  let selected = $state<Movie | null>(null);
  // The visible side is faceA on an even spin and faceB on an odd one.
  // Spin only grows, so a finished turn never swings back to zero.
  let faceA = $state<Movie | null>(null);
  let faceB = $state<Movie | null>(null);
  let queued = $state<Movie | null>(null);
  let score = $state<number | null>(null);
  let random = $state(false);
  let chosen = $state<Rarity | null>(null);
  let arrival = $state(0);
  let spin = $state(0);
  let turning = $state(false);

  let empty = $state<string | null>(null);
  let error = $state<string | null>(null);
  let busy = $state(false);
  let saving = $state(false);
  let saved = $state(false);
  let openedId = $state<string | null>(null);
  let origin = $state<HTMLElement | null>(null);

  let request = 0;
  let seenRate = 0;
  let loadedGeneration = -1;
  let turnToken = 0;
  let turnTimer = 0;
  let epoch = 0;
  let saveToken = 0;
  let savedTimer = 0;
  let clearing = $state(false);
  let clearStamp = 0;
  let clearTimer = 0;

  const finder = $derived(readFinder(query));
  const shown = $derived(spin % 2 === 0 ? faceA : faceB);
  const rarityName = $derived(
    bands.find((band) => band.id === (random ? selected?.hashRarity : chosen))?.label ?? "",
  );
  const openedMovie = $derived(
    openedId === null ? null : (shown?.id === openedId ? shown : selected?.id === openedId ? selected : null),
  );

  $effect(() => {
    const opened = generation;
    const title = finder.search;
    void load(opened, title);
  });

  // A card opened on another tab asks for this movie by stamp, including the first visit.
  $effect(() => {
    const movie = ratePick;
    const stamp = rateStamp;
    if (movie === null || stamp === seenRate) {
      return;
    }
    seenRate = stamp;
    menuOpen = false;
    showMovie(movie);
  });

  $effect(() => {
    return () => {
      window.clearTimeout(clearTimer);
      window.clearTimeout(savedTimer);
    };
  });

  // A modal card stays in the top layer. Close it when this screen is hidden.
  $effect(() => {
    if (screenShown) {
      return;
    }
    openedId = null;
    origin = null;
  });

  $effect(() => {
    if (active > Math.max(suggestions.length - 1, 0)) {
      active = 0;
    }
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
    if (!gearOpen) {
      return;
    }
    const root = gearRoot;
    const close = (event: PointerEvent) => {
      if (root && event.target instanceof Node && root.contains(event.target)) {
        return;
      }
      gearOpen = false;
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  });

  $effect(() => {
    if (!tipOpen) {
      return;
    }
    const root = helpRoot;
    const close = (event: PointerEvent) => {
      if (root && event.target instanceof Node && root.contains(event.target)) {
        return;
      }
      tipOpen = false;
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  });

  async function load(opened: number, title: string) {
    const current = ++request;
    try {
      const list = await api.listMovies("title", true, { title: title || undefined });
      if (current !== request || opened !== generation || title !== finder.search) {
        return;
      }
      suggestions = list.movies;
      catalogTags = list.catalog_tags;
      if (tag !== "" && !catalogTags.includes(tag)) {
        tag = "";
      }
      if (loadedGeneration !== opened) {
        loadedGeneration = opened;
        const id = selected?.id ?? null;
        if (id !== null) {
          let pool = list.movies;
          if (title !== "") {
            const full = await api.listMovies("title", true);
            if (current !== request || opened !== generation) {
              return;
            }
            pool = full.movies;
          }
          const fresh = pool.find((movie) => movie.id === id);
          if (fresh === undefined) {
            clearMovie();
          } else {
            showMovie(fresh);
          }
        }
      }
      error = null;
    } catch (caught) {
      if (current !== request || opened !== generation) {
        return;
      }
      suggestions = [];
      catalogTags = [];
      error = messageFor(caught instanceof ApiError ? caught.code : "io");
    }
  }

  function readFinder(raw: string): { typed: string; search: string } {
    const typed = raw.trim();
    const matched = yearSuffix.exec(typed);
    if (matched === null) {
      return { typed, search: typed };
    }
    const title = matched[1] ?? "";
    if (title === "") {
      return { typed, search: typed };
    }
    return { typed, search: title };
  }

  function optionId(index: number): string {
    return `rate-option-${index}`;
  }

  function onInput() {
    active = 0;
    menuOpen = query.trim() !== "";
  }

  function onFocus() {
    if (query.trim() !== "") {
      menuOpen = true;
    }
  }

  function clearQuery() {
    query = "";
    menuOpen = false;
    active = 0;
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
    if (finder.typed === "" || suggestions.length === 0) {
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!menuOpen) {
        menuOpen = true;
        active = 0;
        reveal(0);
        return;
      }
      active = (active + 1) % suggestions.length;
      reveal(active);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!menuOpen) {
        menuOpen = true;
        active = suggestions.length - 1;
        reveal(active);
        return;
      }
      active = (active - 1 + suggestions.length) % suggestions.length;
      reveal(active);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      choose(menuOpen ? active : 0);
    }
  }

  function choose(index: number) {
    const movie = suggestions[index];
    if (movie === undefined) {
      return;
    }
    menuOpen = false;
    query = movie.title;
    showMovie(movie);
  }

  type YearBound = { accepted: true; year: number | null } | { accepted: false };

  function yearText(event: Event): string {
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement)) {
      return "";
    }
    const next = input.value.replace(/\D/gu, "").slice(0, 4);
    input.value = next;
    return next;
  }

  function yearBound(text: string): YearBound {
    const trimmed = text.trim();
    if (trimmed === "") {
      return { accepted: true, year: null };
    }
    const parsed = Number(trimmed);
    if (!Number.isInteger(parsed)) {
      return { accepted: false };
    }
    return { accepted: true, year: parsed };
  }

  function reduceMotion(): boolean {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function storedCode(value: StoredRarity | null): Rarity | null {
    if (value === null || value === "random") {
      return null;
    }
    return value;
  }

  function cancelClear() {
    clearStamp += 1;
    window.clearTimeout(clearTimer);
    clearing = false;
  }

  function sceneIsClear(): boolean {
    return (
      query === "" &&
      !menuOpen &&
      !gearOpen &&
      !watched &&
      !rated &&
      yearFrom === "" &&
      yearExact === "" &&
      yearTo === "" &&
      tag === "" &&
      selected === null &&
      faceA === null &&
      faceB === null &&
      score === null &&
      !random &&
      chosen === null &&
      empty === null &&
      error === null &&
      openedId === null &&
      !turning &&
      !busy &&
      !saving
    );
  }

  function dropScene() {
    cancelTurn();
    selected = null;
    faceA = null;
    faceB = null;
    spin = 0;
    score = null;
    random = false;
    chosen = null;
    queued = null;
    empty = null;
    openedId = null;
    origin = null;
    clearing = false;
  }

  function finishClear(stamp: number) {
    if (stamp !== clearStamp) {
      return;
    }
    clearStamp += 1;
    window.clearTimeout(clearTimer);
    dropScene();
  }

  function onResultFade(event: TransitionEvent) {
    if (!clearing || event.target !== event.currentTarget || event.propertyName !== "opacity") {
      return;
    }
    finishClear(clearStamp);
  }

  function reset() {
    if (clearing || sceneIsClear()) {
      return;
    }
    epoch += 1;
    saved = false;
    window.clearTimeout(savedTimer);
    query = "";
    menuOpen = false;
    active = 0;
    gearOpen = false;
    watched = false;
    rated = false;
    yearFrom = "";
    yearExact = "";
    yearTo = "";
    tag = "";
    error = null;
    openedId = null;
    origin = null;
    selected = null;
    score = null;
    random = false;
    chosen = null;
    const hasResult = faceA !== null || faceB !== null || empty !== null;
    if (!hasResult || reduceMotion()) {
      dropScene();
      return;
    }
    cancelTurn();
    const stamp = ++clearStamp;
    clearing = true;
    window.clearTimeout(clearTimer);
    clearTimer = window.setTimeout(() => finishClear(stamp), 450);
  }

  function showMovie(movie: Movie) {
    cancelClear();
    const changed = selected?.id !== movie.id;
    cancelTurn();
    selected = movie;
    score = movie.score;
    random = movie.stored === "random";
    chosen = storedCode(movie.stored);
    empty = null;
    openedId = null;
    origin = null;
    if (changed) {
      faceA = movie;
      faceB = movie;
      spin = 0;
      arrival += 1;
    } else {
      paint(movie);
    }
  }

  function clearMovie() {
    cancelTurn();
    selected = null;
    faceA = null;
    faceB = null;
    spin = 0;
    score = null;
    random = false;
    chosen = null;
    openedId = null;
    origin = null;
  }

  function paint(movie: Movie) {
    if (spin % 2 === 0) {
      faceA = movie;
    } else {
      faceB = movie;
    }
  }

  // The scene shows the face RateMovie will store. A missing score stays plain.
  // The saved movie replaces this once the request returns.
  function draftFace(movie: Movie): Movie {
    const mode: StoredRarity | null = random ? "random" : chosen;
    const rarity = score === null || mode === null ? null : mode === "random" ? movie.hashRarity : mode;
    const source = rarity === null ? "plain" : mode === "random" ? "random" : "chosen";
    return {
      ...movie,
      rarity,
      source,
      score,
      share: source === "random" ? movie.share : null,
    };
  }

  function syncFace() {
    const movie = selected;
    if (movie === null) {
      return;
    }
    const next = draftFace(movie);
    const current = shown;
    if (current === null || current.id !== next.id) {
      cancelTurn();
      faceA = next;
      faceB = next;
      spin = 0;
      return;
    }
    if (current.rarity === next.rarity) {
      paint(next);
      return;
    }
    if (reduceMotion()) {
      cancelTurn();
      paint(next);
      return;
    }
    if (turning) {
      queued = next;
      return;
    }
    startTurn(next);
  }

  // The far side is already the new face before the angle moves, so the
  // landing side is that face. The count is not put back to zero.
  function startTurn(next: Movie) {
    const token = turnToken + 1;
    turnToken = token;
    if (spin % 2 === 0) {
      faceB = next;
    } else {
      faceA = next;
    }
    queued = null;
    turning = true;
    window.clearTimeout(turnTimer);
    requestAnimationFrame(() => {
      if (token !== turnToken) {
        return;
      }
      spin += 1;
      turnTimer = window.setTimeout(() => finishTurn(token), 700);
    });
  }

  function finishTurn(token: number) {
    if (token !== turnToken || !turning) {
      return;
    }
    turnToken += 1;
    window.clearTimeout(turnTimer);
    turning = false;
    const again = queued;
    queued = null;
    const current = shown;
    if (again === null || current === null || again.id !== current.id) {
      return;
    }
    if (again.rarity === current.rarity || reduceMotion()) {
      paint(again);
      return;
    }
    startTurn(again);
  }

  function cancelTurn() {
    turnToken += 1;
    window.clearTimeout(turnTimer);
    turning = false;
    queued = null;
  }

  function onTurnEnd(event: TransitionEvent) {
    const node = event.target;
    if (!(node instanceof HTMLElement) || !node.classList.contains("rate-turn")) {
      return;
    }
    if (event.propertyName !== "--rate-spin") {
      return;
    }
    finishTurn(turnToken);
  }

  function bandFor(value: number): Rarity {
    const band = bands.find((item) => value >= item.from && value <= item.to);
    return band === undefined ? "common" : band.id;
  }

  // The checkbox hides this choice. A later score still replaces it, so
  // turning the checkbox off follows the latest score.
  function pickScore(value: number) {
    if (score === value) {
      return;
    }
    score = value;
    chosen = bandFor(value);
    syncFace();
    void persist();
  }

  function pickRarity(id: Rarity) {
    if (random || selected === null || chosen === id) {
      return;
    }
    chosen = id;
    syncFace();
    void persist();
  }

  function onRandom(event: Event) {
    event.preventDefault();
    if (selected === null) {
      return;
    }
    random = !random;
    syncFace();
    void persist();
  }

  function showSaved() {
    saved = false;
    window.clearTimeout(savedTimer);
    requestAnimationFrame(() => {
      saved = true;
      savedTimer = window.setTimeout(() => {
        saved = false;
      }, 1600);
    });
  }

  async function roll() {
    if (busy) {
      return;
    }
    const from = yearBound(yearFrom);
    const exact = yearBound(yearExact);
    const to = yearBound(yearTo);
    if (!from.accepted || !exact.accepted || !to.accepted) {
      error = "Введите год.";
      return;
    }
    cancelClear();
    const stamp = epoch;
    busy = true;
    try {
      const picked = await api.randomMovie({
        watched,
        count: 1,
        yearFrom: from.year,
        yearExact: exact.year,
        yearTo: to.year,
        tag: tag === "" ? null : tag,
        rated,
      });
      if (stamp !== epoch) {
        return;
      }
      const movie = picked[0];
      if (movie === undefined) {
        clearMovie();
        empty = watched
          ? "Нет просмотренных фильмов по этим параметрам."
          : "Нет непросмотренных фильмов по этим параметрам.";
      } else {
        menuOpen = false;
        showMovie(movie);
      }
      error = null;
    } catch (caught) {
      if (stamp !== epoch) {
        return;
      }
      error = messageFor(caught instanceof ApiError ? caught.code : "io");
    } finally {
      busy = false;
    }
  }

  async function persist() {
    const movie = selected;
    const picked = score;
    if (movie === null || picked === null) {
      return;
    }
    const token = ++saveToken;
    const stamp = epoch;
    const mode = random ? "random" : chosen;
    saving = true;
    try {
      const updated = await api.rateMovie(movie.id, picked, mode);
      if (token !== saveToken || stamp !== epoch) {
        return;
      }
      selected = updated;
      if (!turning) {
        paint(updated);
      }
      error = null;
      showSaved();
    } catch (caught) {
      if (token !== saveToken || stamp !== epoch) {
        return;
      }
      error = messageFor(caught instanceof ApiError ? caught.code : "io");
    } finally {
      if (token === saveToken) {
        saving = false;
      }
    }
  }

  function open(event: MouseEvent) {
    if (turning || clearing) {
      return;
    }
    const button = event.currentTarget;
    const movie = shown;
    if (!(button instanceof HTMLElement) || movie === null) {
      return;
    }
    origin = button;
    openedId = movie.id;
  }

  function close() {
    openedId = null;
    origin = null;
  }

  function forget(movie: Movie) {
    if (selected?.id === movie.id) {
      clearMovie();
    }
  }

  function adopt(updated: Movie) {
    if (selected?.id === updated.id) {
      selected = updated;
      score = updated.score;
    }
    if (shown?.id === updated.id && shown !== null) {
      paint(updated);
    }
  }

  async function toggle(movie: Movie, next: boolean) {
    const previous = movie.watched;
    if (selected?.id === movie.id) {
      selected = { ...selected, watched: next };
    }
    if (shown?.id === movie.id && shown !== null) {
      paint({ ...shown, watched: next });
    }
    try {
      const updated = await api.setWatched(movie.id, next);
      if (selected?.id === updated.id) {
        selected = { ...selected, watched: updated.watched };
      }
      if (shown?.id === updated.id && shown !== null) {
        paint({ ...shown, watched: updated.watched });
      }
      error = null;
    } catch (caught) {
      if (selected?.id === movie.id) {
        selected = { ...selected, watched: previous };
      }
      if (shown?.id === movie.id && shown !== null) {
        paint({ ...shown, watched: previous });
      }
      error = messageFor(caught instanceof ApiError ? caught.code : "io");
    }
  }
</script>

<section class="panel rate-panel">
  <h2>Оценка</h2>
  <div class="rate-pick">
    <div class="finder" bind:this={finderRoot}>
      <div class="finder-field">
        <Search class="icon" aria-hidden="true" />
        <input
          bind:value={query}
          type="text"
          role="combobox"
          aria-expanded={menuOpen}
          aria-controls="rate-list"
          aria-activedescendant={menuOpen ? optionId(active) : undefined}
          aria-autocomplete="list"
          aria-label="Поиск"
          autocomplete="off"
          placeholder="Поиск"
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
        <div class="finder-list" id="rate-list" role="listbox">
          {#each suggestions as movie, index (movie.id)}
            <button
              id={optionId(index)}
              type="button"
              role="option"
              tabindex={-1}
              aria-selected={active === index}
              class:is-active={active === index}
              onmousedown={(event) => event.preventDefault()}
              onclick={() => choose(index)}
            >
              <span class="finder-title">{movie.title}</span>
              {#if movie.year !== null}
                <span class="finder-year">{movie.year}</span>
              {/if}
            </button>
          {/each}
        </div>
      {/if}
    </div>
    <button class="ghost" type="button" onclick={reset}>
      <Eraser class="icon" aria-hidden="true" />
      Сбросить
    </button>
    <button class="primary" type="button" disabled={busy} onclick={() => void roll()}>
      <Dices class="icon" aria-hidden="true" />
      Случайно
    </button>
    <div class="rate-gear" bind:this={gearRoot}>
      <button
        class="ghost icon-button"
        type="button"
        aria-label="Настройки случайного выбора"
        aria-haspopup="dialog"
        aria-expanded={gearOpen}
        aria-controls="rate-gear"
        onclick={() => (gearOpen = !gearOpen)}
      >
        <Settings class="icon" aria-hidden="true" />
      </button>
      {#if gearOpen}
        <div class="rate-pop" id="rate-gear">
          <div class="random-field">
            <span class="with-icon" id="rate-score">
              <Star class="icon" aria-hidden="true" />
              Оценка
            </span>
            <div class="segment" role="group" aria-labelledby="rate-score">
              <button type="button" aria-pressed={!rated} onclick={() => (rated = false)}>
                Неоцененные
              </button>
              <button type="button" aria-pressed={rated} onclick={() => (rated = true)}>
                Оцененные
              </button>
            </div>
          </div>
          <div class="random-field">
            <span class="with-icon" id="rate-status">
              <Eye class="icon" aria-hidden="true" />
              Статус
            </span>
            <div class="segment" role="group" aria-labelledby="rate-status">
              <button type="button" aria-pressed={!watched} onclick={() => (watched = false)}>
                Непросмотренный
              </button>
              <button type="button" aria-pressed={watched} onclick={() => (watched = true)}>
                Просмотренный
              </button>
            </div>
          </div>
          <div class="random-field">
            <span class="with-icon" id="rate-year">
              <Calendar class="icon" aria-hidden="true" />
              Год
            </span>
            <div class="year-set" role="group" aria-labelledby="rate-year">
              <label>
                От
                <input
                  value={yearFrom}
                  type="text"
                  inputmode="numeric"
                  maxlength="4"
                  oninput={(event) => (yearFrom = yearText(event))}
                />
              </label>
              <label>
                Точный
                <input
                  value={yearExact}
                  type="text"
                  inputmode="numeric"
                  maxlength="4"
                  oninput={(event) => (yearExact = yearText(event))}
                />
              </label>
              <label>
                До
                <input
                  value={yearTo}
                  type="text"
                  inputmode="numeric"
                  maxlength="4"
                  oninput={(event) => (yearTo = yearText(event))}
                />
              </label>
            </div>
          </div>
          <div class="random-field">
            <label>
              <span class="with-icon">
                <TagsIcon class="icon" aria-hidden="true" />
                Тег
              </span>
              <select bind:value={tag}>
                <option value="">Не выбран</option>
                {#each catalogTags as name (name)}
                  <option value={name}>{name}</option>
                {/each}
              </select>
            </label>
          </div>
        </div>
      {/if}
    </div>
  </div>
  <div class="rate-scene" class:is-clearing={clearing} aria-busy={turning}>
    {#if shown}
      {#key arrival}
        <div class="card-arrive" ontransitionend={onResultFade}>
          <button
            class="card-open"
            type="button"
            aria-label={shown.title}
            disabled={turning || clearing}
            onclick={open}
          >
            <div
              class="rate-turn"
              class:is-turning={turning}
              style:--rate-spin={spin}
              ontransitionend={onTurnEnd}
            >
              {#if faceA}
                <div class="rate-face" class:is-back={spin % 2 === 1}>
                  <MovieCard movie={faceA} />
                </div>
              {/if}
              {#if faceB}
                <div class="rate-face rate-face-next" class:is-back={spin % 2 === 0}>
                  <MovieCard movie={faceB} />
                </div>
              {/if}
            </div>
          </button>
        </div>
      {/key}
    {:else if empty}
      <p class="random-empty" ontransitionend={onResultFade}>{empty}</p>
    {/if}
  </div>
  <div class="rate-controls">
    <div class="score-switch" role="group" aria-label="Оценка">
      {#each scores as value (value)}
        <button
          class="score-key score-key-{value}"
          type="button"
          aria-pressed={score === value}
          disabled={selected === null}
          onclick={() => pickScore(value)}
        >
          {value}
        </button>
      {/each}
    </div>
    <div class="rate-random">
      <label>
        <input type="checkbox" checked={random} disabled={selected === null} onclick={onRandom} />
        <span>Использовать случайную редкость</span>
      </label>
      <span class="rate-help" class:is-open={tipOpen} bind:this={helpRoot}>
        <button
          class="rate-help-button"
          type="button"
          aria-expanded={tipOpen}
          aria-label="Как работает случайная редкость"
          onclick={() => (tipOpen = !tipOpen)}
        >?</button>
        <span class="rate-tip" role="tooltip">
          Редкость выбирается по названию и году фильма. Один и тот же фильм всегда получает одну и ту
          же редкость. Теги и отметка просмотра на неё не влияют.
        </span>
      </span>
    </div>
    <div class="rarity-switch" class:is-locked={random} role="group" aria-label="Редкость">
      {#each bands as band (band.id)}
        <button
          class="rarity-key"
          type="button"
          style:--span={band.to - band.from + 1}
          data-rarity={band.id}
          data-tip={band.label}
          aria-pressed={random ? selected?.hashRarity === band.id : chosen === band.id}
          aria-label={band.label}
          disabled={selected === null || random}
          onclick={() => pickRarity(band.id)}
        >
          <RarityMark rarity={band.id} />
        </button>
      {/each}
    </div>
    <p class="rarity-current">{rarityName}</p>
    <p class="rate-saved" class:is-on={saved} aria-live="polite">{saved ? "Сохранено" : ""}</p>
  </div>
  {#if error}
    <p class="banner">{error}</p>
  {/if}
  <CardDialog
    movie={openedMovie}
    {origin}
    onclose={close}
    onwatched={(movie, next) => void toggle(movie, next)}
    onrevised={adopt}
    ondeleted={forget}
  />
</section>
