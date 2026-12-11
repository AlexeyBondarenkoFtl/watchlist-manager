<script lang="ts">
  import { onMount } from "svelte";
  import AddTab from "$lib/AddTab.svelte";
  import { api, ApiError, type Source } from "$lib/api";
  import FolderPicker from "$lib/FolderPicker.svelte";
  import ListTab from "$lib/ListTab.svelte";
  import { messageFor } from "$lib/messages";
  import RandomTab from "$lib/RandomTab.svelte";

  type Tab = "list" | "add" | "random";

  const tabs: { id: Tab; label: string }[] = [
    { id: "list", label: "Список" },
    { id: "add", label: "Добавить" },
    { id: "random", label: "Случайный фильм" },
  ];

  let tab = $state<Tab>("list");
  let source = $state<Source | null>(null);
  let notice = $state<string | null>(null);
  let picking = $state(false);

  onMount(() => {
    void api
      .getSource()
      .then((saved) => {
        source = saved;
      })
      .catch((caught) => {
        notice = messageFor(caught instanceof ApiError ? caught.code : "io");
      });
  });

  function shortPath(path: string): string {
    const parts = path.split(/[/\\]/).filter(Boolean);
    return parts.slice(-2).join("/");
  }

  function chooseFolder() {
    picking = true;
  }

  async function useFolder(path: string) {
    source = await api.setSource(path);
    notice = null;
    picking = false;
  }
</script>

<div class="shell">
  <aside class="sidebar">
    <p class="brand">Watchlist</p>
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
      <p class="source-path" title={source?.path ?? ""}>
        {source ? shortPath(source.path) : "Папка не выбрана"}
      </p>
      {#if notice}
        <p class="banner">{notice}</p>
      {/if}
      <button class="ghost" type="button" onclick={chooseFolder}>
        {source ? "Сменить папку" : "Выбрать папку"}
      </button>
    </div>
  </aside>
  <main class="content">
    {#if tab === "list"}
      <ListTab sourcePath={source?.path ?? null} onChoose={chooseFolder} />
    {:else if tab === "add"}
      <AddTab sourcePath={source?.path ?? null} onChoose={chooseFolder} />
    {:else}
      <RandomTab sourcePath={source?.path ?? null} onChoose={chooseFolder} />
    {/if}
  </main>
  {#if picking}
    <FolderPicker onClose={() => (picking = false)} onSelect={useFolder} />
  {/if}
</div>
