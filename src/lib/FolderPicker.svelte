<script lang="ts">
  import { onMount } from "svelte";
  import { api, ApiError, type DirectoryListing } from "$lib/api";
  import { messageFor } from "$lib/messages";

  let {
    onClose,
    onSelect,
  }: {
    onClose: () => void;
    onSelect: (path: string) => Promise<void>;
  } = $props();

  let dialog = $state<HTMLDialogElement | null>(null);
  let listing = $state<DirectoryListing | null>(null);
  let error = $state<string | null>(null);
  let loading = $state(true);
  let saving = $state(false);

  function childPath(parent: string, name: string): string {
    const separator = parent.includes("\\") ? "\\" : "/";
    return parent.endsWith(separator) ? parent + name : `${parent}${separator}${name}`;
  }

  async function load(path: string | null) {
    loading = true;
    try {
      listing = await api.browse(path);
      error = null;
    } catch (caught) {
      error = messageFor(caught instanceof ApiError ? caught.code : "io");
    } finally {
      loading = false;
    }
  }

  async function confirm() {
    if (!listing || saving) {
      return;
    }
    saving = true;
    try {
      await onSelect(listing.path);
    } catch (caught) {
      error = messageFor(caught instanceof ApiError ? caught.code : "io");
      saving = false;
    }
  }

  onMount(() => {
    dialog?.showModal();
    void load(null);
  });
</script>

<dialog
  bind:this={dialog}
  class="picker"
  aria-labelledby="folder-title"
  oncancel={onClose}
  onclick={(event) => {
    if (!dialog) {
      return;
    }
    const rect = dialog.getBoundingClientRect();
    const inside =
      event.clientX >= rect.left &&
      event.clientX <= rect.right &&
      event.clientY >= rect.top &&
      event.clientY <= rect.bottom;
    if (!inside) {
      onClose();
    }
  }}
>
  <h2 id="folder-title">Папка с фильмами</h2>
  {#if listing}
    <p class="picker-path">{listing.path}</p>
    <div class="dir-list">
      {#if listing.parent}
        <button type="button" disabled={loading || saving} onclick={() => load(listing?.parent ?? null)}>
          ..
        </button>
      {/if}
      {#each listing.directories as name}
        <button
          type="button"
          disabled={loading || saving}
          onclick={() => listing && load(childPath(listing.path, name))}
        >
          {name}
        </button>
      {/each}
      {#if listing.directories.length === 0}
        <p class="muted">Нет вложенных папок.</p>
      {/if}
    </div>
  {:else if loading}
    <p class="muted">Загрузка…</p>
  {/if}
  {#if error}
    <p class="banner">{error}</p>
  {/if}
  <div class="picker-actions">
    <button class="ghost" type="button" onclick={onClose}>Отмена</button>
    <button class="primary" type="button" disabled={!listing || loading || saving} onclick={confirm}>
      Выбрать эту папку
    </button>
  </div>
</dialog>
