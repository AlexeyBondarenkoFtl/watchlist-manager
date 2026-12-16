<script lang="ts">
  import { api, ApiError, type ImportReport } from "$lib/api";
  import ListTab from "$lib/ListTab.svelte";
  import { messageFor } from "$lib/messages";
  import RandomTab from "$lib/RandomTab.svelte";
  import { readTransfer, saveZip } from "$lib/transfer";

  type Tab = "list" | "random";

  const tabs: { id: Tab; label: string }[] = [
    { id: "list", label: "Список" },
    { id: "random", label: "Случайный фильм" },
  ];

  let tab = $state<Tab>("list");
  let generation = $state(0);
  let notice = $state<string | null>(null);
  let fileInput = $state<HTMLInputElement | null>(null);
  let folderInput = $state<HTMLInputElement | null>(null);

  async function takeFiles(input: HTMLInputElement) {
    const files = input.files === null ? [] : [...input.files];
    input.value = "";
    if (files.length === 0) {
      return;
    }
    try {
      const report = await api.importLibrary(await readTransfer(files));
      if (report.stored > 0) {
        generation += 1;
      }
      notice = importNotice(report);
    } catch (caught) {
      notice = messageFor(caught instanceof ApiError ? caught.code : "io");
    }
  }

  function importNotice(report: ImportReport): string | null {
    if (report.stored === 0) {
      return "В выбранных файлах нет Markdown.";
    }
    if (report.skipped.length > 0) {
      return "Часть файлов пропущена.";
    }
    return null;
  }

  async function exportLibrary() {
    try {
      saveZip(await api.exportLibrary());
      notice = null;
    } catch (caught) {
      notice = messageFor(caught instanceof ApiError ? caught.code : "io");
    }
  }

  function onFiles(event: Event) {
    const input = event.currentTarget;
    if (input instanceof HTMLInputElement) {
      void takeFiles(input);
    }
  }
</script>

<div class="shell">
  <aside class="sidebar">
    <p class="brand">
      <span class="brand-mark">
        <span class="brand-name">Watchlist</span>
        <span aria-hidden="true">watch</span><span class="brand-list" aria-hidden="true">list</span>
      </span>
    </p>
    <nav class="tabs" aria-label="Разделы">
      {#each tabs as item}
        <button
          class="tab"
          type="button"
          aria-current={tab === item.id ? "page" : undefined}
          onclick={() => (tab = item.id)}
        >
          {item.label}
        </button>
      {/each}
    </nav>
    <div class="source">
      <p class="source-path">Импорт заменяет библиотеку.</p>
      {#if notice}
        <p class="banner">{notice}</p>
      {/if}
      <button class="ghost" type="button" onclick={() => fileInput?.click()}>Импорт</button>
      <button class="ghost" type="button" onclick={() => folderInput?.click()}>Папка</button>
      <button class="ghost" type="button" onclick={() => void exportLibrary()}>Экспорт</button>
      <input
        bind:this={fileInput}
        type="file"
        multiple
        accept=".md,.zip,text/markdown,application/zip"
        hidden
        onchange={onFiles}
      />
      <input
        bind:this={folderInput}
        type="file"
        multiple
        webkitdirectory
        hidden
        onchange={onFiles}
      />
    </div>
  </aside>
  <main class="content">
    {#if tab === "list"}
      <ListTab {generation} />
    {:else}
      <RandomTab {generation} />
    {/if}
  </main>
</div>
