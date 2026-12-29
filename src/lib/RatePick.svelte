<script lang="ts">
  import Dices from "@lucide/svelte/icons/dices";
  import Eraser from "@lucide/svelte/icons/eraser";
  import Eye from "@lucide/svelte/icons/eye";
  import Search from "@lucide/svelte/icons/search";
  import Settings from "@lucide/svelte/icons/settings";
  import Star from "@lucide/svelte/icons/star";
  import TagsIcon from "@lucide/svelte/icons/tags";
  import X from "@lucide/svelte/icons/x";
  import { tick } from "svelte";
  import type { Movie } from "$lib/api";

  let {
    query = $bindable(),
    menuOpen = $bindable(),
    active = $bindable(),
    gearOpen = $bindable(),
    watched = $bindable(),
    rated = $bindable(),
    tag = $bindable(),
    finderRoot = $bindable(),
    gearRoot = $bindable(),
    finder,
    suggestions,
    catalogTags,
    busy,
    onreset,
    onroll,
    onchoose,
  }: {
    query: string;
    menuOpen: boolean;
    active: number;
    gearOpen: boolean;
    watched: boolean;
    rated: boolean;
    tag: string;
    finderRoot: HTMLDivElement | null;
    gearRoot: HTMLDivElement | null;
    finder: { typed: string; search: string };
    suggestions: Movie[];
    catalogTags: string[];
    busy: boolean;
    onreset: () => void;
    onroll: () => void;
    onchoose: (movie: Movie) => void;
  } = $props();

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
    onchoose(movie);
  }
</script>

<div class="finder" bind:this={finderRoot}>
  <div class="finder-field">
    <Search class="icon" aria-hidden="true" />
    <input
      bind:value={query}
      type="text"
      role="combobox"
      aria-expanded={menuOpen && suggestions.length > 0}
      aria-controls="rate-list"
      aria-activedescendant={menuOpen && suggestions.length > 0 ? optionId(active) : undefined}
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
  {#if menuOpen && finder.typed !== "" && suggestions.length > 0}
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
<button class="ghost" type="button" onclick={onreset}>
  <Eraser class="icon" aria-hidden="true" />
  Сбросить
</button>
<button class="primary" type="button" disabled={busy} onclick={onroll}>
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
