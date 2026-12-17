<script lang="ts">
  import Calendar from "@lucide/svelte/icons/calendar";
  import Eye from "@lucide/svelte/icons/eye";
  import Film from "@lucide/svelte/icons/film";
  import TagsIcon from "@lucide/svelte/icons/tags";
  import { tick } from "svelte";

  let {
    open,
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

  function yearText(event: Event): string {
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement)) {
      return "";
    }
    const next = input.value.replace(/\D/gu, "").slice(0, 4);
    input.value = next;
    return next;
  }
  let titleInput = $state<HTMLInputElement | null>(null);

  $effect(() => {
    const node = dialog;
    const showing = open;
    if (!node) {
      return;
    }
    if (showing && !node.open) {
      node.showModal();
      void tick().then(() => titleInput?.focus());
      return;
    }
    if (!showing && node.open) {
      node.close();
    }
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
</script>

<dialog class="add-dialog" bind:this={dialog} aria-labelledby="add-movie-title" oncancel={cancel}>
  <form onsubmit={submit}>
    <h2 id="add-movie-title">Новый фильм</h2>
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
    {#if error}
      <p class="banner">{error}</p>
    {/if}
    <div class="picker-actions">
      <button class="ghost" type="button" disabled={busy} onclick={oncancel}>Отмена</button>
      <button class="primary" type="submit" disabled={busy}>Добавить</button>
    </div>
  </form>
</dialog>
