<script lang="ts">
  import Calendar from "@lucide/svelte/icons/calendar";
  import Eye from "@lucide/svelte/icons/eye";
  import Film from "@lucide/svelte/icons/film";
  import TagsIcon from "@lucide/svelte/icons/tags";
  import { tick } from "svelte";

  let {
    open,
    suggested = false,
    title = $bindable(),
    year = $bindable(),
    watched = $bindable(),
    tags = $bindable(),
    error,
    busy,
    onsubmit,
    oncancel,
  }: {
    open: boolean;
    suggested?: boolean;
    title: string;
    year: string;
    watched: boolean;
    tags: string;
    error: string | null;
    busy: boolean;
    onsubmit: (draft: { title: string; year: string; watched: boolean; tags: string }) => void;
    oncancel: () => void;
  } = $props();

  let dialog = $state<HTMLDialogElement | null>(null);
  let detailsOpen = $state(false);
  let titleInput = $state<HTMLInputElement | null>(null);
  let yearInput = $state<HTMLInputElement | null>(null);

  const confirming = $derived(suggested && !detailsOpen);
  const needsYear = $derived(year.trim() === "");

  function yearText(event: Event): string {
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement)) {
      return "";
    }
    const next = input.value.replace(/\D/gu, "").slice(0, 4);
    input.value = next;
    return next;
  }

  $effect(() => {
    const node = dialog;
    const showing = open;
    if (!node) {
      return;
    }
    if (showing && !node.open) {
      detailsOpen = false;
      node.showModal();
      const view = window.visualViewport;
      if (view) {
        node.style.setProperty("--dialog-view", `${view.height}px`);
      }
      // A suggestion already has the title. Focusing it would open the keyboard again.
      if (!suggested) {
        void tick().then(() => titleInput?.focus());
      }
      return;
    }
    if (!showing && node.open) {
      node.close();
      node.style.removeProperty("--dialog-view");
    }
  });

  $effect(() => {
    const node = dialog;
    if (!open || !node) {
      return;
    }
    const fit = () => {
      const view = window.visualViewport;
      if (view) {
        node.style.setProperty("--dialog-view", `${view.height}px`);
      }
    };
    const viewport = window.visualViewport;
    viewport?.addEventListener("resize", fit);
    viewport?.addEventListener("scroll", fit);
    window.addEventListener("resize", fit);
    return () => {
      viewport?.removeEventListener("resize", fit);
      viewport?.removeEventListener("scroll", fit);
      window.removeEventListener("resize", fit);
    };
  });

  function submit(event: SubmitEvent) {
    event.preventDefault();
    if (busy) {
      return;
    }
    onsubmit({ title, year, watched, tags });
  }

  function cancel(event: Event) {
    event.preventDefault();
    if (busy) {
      return;
    }
    oncancel();
  }

  function revealDetails() {
    detailsOpen = true;
    void tick().then(() => titleInput?.focus());
  }
</script>

<dialog class="add-dialog" class:is-confirm={confirming} bind:this={dialog} aria-labelledby="add-movie-title" oncancel={cancel}>
  <form onsubmit={submit}>
    <h2 id="add-movie-title">{confirming ? "Добавить фильм" : "Новый фильм"}</h2>
    {#if confirming}
      <p class="add-confirm-title">{title}</p>
      {#if needsYear}
        <label>
          <span class="with-icon">
            <Calendar class="icon" aria-hidden="true" />
            Год
          </span>
          <input
            bind:this={yearInput}
            value={year}
            type="text"
            inputmode="numeric"
            name="year"
            maxlength="4"
            autocomplete="off"
            oninput={(event) => (year = yearText(event))}
          />
        </label>
      {:else}
        <p class="add-confirm-year">{year}</p>
      {/if}
      <button class="ghost add-details" type="button" onclick={revealDetails}>Изменить</button>
    {:else}
      <label>
        <span class="with-icon">
          <Film class="icon" aria-hidden="true" />
          Название
        </span>
        <input bind:this={titleInput} bind:value={title} type="text" name="title" autocomplete="off" />
      </label>
      <label>
        <span class="with-icon">
          <Calendar class="icon" aria-hidden="true" />
          Год
        </span>
        <input
          value={year}
          type="text"
          inputmode="numeric"
          name="year"
          maxlength="4"
          autocomplete="off"
          oninput={(event) => (year = yearText(event))}
        />
      </label>
      <div class="add-field">
        <span class="with-icon">
          <Eye class="icon" aria-hidden="true" />
          Статус
        </span>
        <label class="check">
          <input bind:checked={watched} type="checkbox" name="watched" />
          Просмотрен
        </label>
      </div>
      <label>
        <span class="with-icon">
          <TagsIcon class="icon" aria-hidden="true" />
          Теги
        </span>
        <input
          bind:value={tags}
          type="text"
          name="tags"
          autocomplete="off"
          placeholder="через запятую"
        />
      </label>
    {/if}
    {#if error}
      <p class="banner">{error}</p>
    {/if}
    <div class="picker-actions">
      <button class="ghost" type="button" disabled={busy} onclick={oncancel}>Отмена</button>
      <button class="primary" type="submit" disabled={busy}>Добавить</button>
    </div>
  </form>
</dialog>
