<script lang="ts">
  import Cog from "@lucide/svelte/icons/cog";
  import LayoutGrid from "@lucide/svelte/icons/layout-grid";
  import Shuffle from "@lucide/svelte/icons/shuffle";
  import Star from "@lucide/svelte/icons/star";
  import type { LucideIcon } from "@lucide/svelte";
  import { api, ApiError, type ImportReport } from "$lib/api";
  import ListTab from "$lib/ListTab.svelte";
  import { messageFor } from "$lib/messages";
  import RandomTab from "$lib/RandomTab.svelte";
  import { pickQuote } from "$lib/quotes";
  import RateTab from "$lib/RateTab.svelte";
  import SettingsDialog from "$lib/SettingsDialog.svelte";
  import { readTransfer, saveZip } from "$lib/transfer";

  type Tab = "list" | "random" | "rate";

  const tabs: { id: Tab; label: string; icon: LucideIcon }[] = [
    { id: "list", label: "Список", icon: LayoutGrid },
    { id: "random", label: "Случайный фильм", icon: Shuffle },
    { id: "rate", label: "Оценка", icon: Star },
  ];

  let tab = $state<Tab>("list");
  let generation = $state(0);
  let notice = $state<string | null>(null);
  let settingsOpen = $state(false);
  const quote = pickQuote();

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
</script>

<div class="shell">
  <aside class="sidebar">
    <p class="brand">
      <span class="brand-mark">
        <span class="brand-name">Watchlist</span>
        <span aria-hidden="true">watch</span><span class="brand-list" aria-hidden="true">list</span>
      </span>
    </p>
    <p class="sidebar-quote">{quote}</p>
    <nav class="tabs" aria-label="Разделы">
      {#each tabs as item}
        {@const Icon = item.icon}
        <button
          class="tab"
          type="button"
          aria-current={tab === item.id ? "page" : undefined}
          onclick={() => (tab = item.id)}
        >
          <Icon class="icon icon-nav" aria-hidden="true" />
          {item.label}
        </button>
      {/each}
      <button
        class="tab tab-settings"
        type="button"
        aria-haspopup="dialog"
        aria-expanded={settingsOpen}
        aria-controls="settings-dialog"
        onclick={() => (settingsOpen = true)}
      >
        <Cog class="icon icon-nav" aria-hidden="true" />
        Настройки
      </button>
    </nav>
  </aside>
  <main class="content">
    {#if tab === "list"}
      <ListTab {generation} />
    {:else if tab === "random"}
      <RandomTab {generation} />
    {:else}
      <RateTab {generation} />
    {/if}
  </main>
</div>
<SettingsDialog
  open={settingsOpen}
  {notice}
  onclose={() => (settingsOpen = false)}
  onfiles={(input) => void takeFiles(input)}
  onexport={() => void exportLibrary()}
/>
