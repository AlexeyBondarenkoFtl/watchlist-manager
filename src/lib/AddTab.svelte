<script lang="ts">
  import { api, ApiError } from "$lib/api";
  import { messageFor } from "$lib/messages";

  let {
    sourcePath,
    onChoose,
  }: {
    sourcePath: string | null;
    onChoose: () => void;
  } = $props();

  let title = $state("");
  let year = $state("");
  let tags = $state("");
  let watched = $state(false);
  let error = $state<string | null>(null);
  let saved = $state(false);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    saved = false;
    if (title.trim() === "") {
      error = "Введите название.";
      return;
    }
    const yearText = String(year ?? "").trim();
    const parsedYear = Number(yearText);
    if (yearText === "" || !Number.isInteger(parsedYear)) {
      error = "Введите год.";
      return;
    }
    try {
      await api.addMovie({
        title,
        year: parsedYear,
        watched,
        tags: tags.split(","),
      });
      title = "";
      year = "";
      tags = "";
      watched = false;
      error = null;
      saved = true;
    } catch (caught) {
      error = messageFor(caught instanceof ApiError ? caught.code : "io");
    }
  }
</script>

<section class="panel">
  <h2>Добавить</h2>
  {#if !sourcePath}
    <div class="empty">
      <p>Выберите папку с Markdown-файлами.</p>
      <button class="primary" type="button" onclick={onChoose}>Выбрать папку</button>
    </div>
  {:else}
    <form class="form" onsubmit={submit}>
      <label>
        Название
        <input bind:value={title} type="text" name="title" autocomplete="off" />
      </label>
      <label>
        Год
        <input bind:value={year} type="text" inputmode="numeric" name="year" />
      </label>
      <label>
        Теги через запятую
        <input bind:value={tags} type="text" name="tags" autocomplete="off" />
      </label>
      <label class="check">
        <input bind:checked={watched} type="checkbox" name="watched" />
        Просмотрен
      </label>
      <button class="primary" type="submit">Добавить</button>
      {#if error}
        <p class="banner">{error}</p>
      {:else if saved}
        <p class="status">Фильм добавлен.</p>
      {/if}
    </form>
  {/if}
</section>
