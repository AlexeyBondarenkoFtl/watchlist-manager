<script lang="ts">
  import CloudSync from "@lucide/svelte/icons/cloud-sync";
  import type { DropboxLink } from "$lib/api";
  import { syncStatusCopy, syncStatusTone } from "$lib/syncCopy";

  let {
    dropbox,
    onclick,
  }: {
    dropbox: DropboxLink;
    onclick: () => void;
  } = $props();

  const copy = $derived(syncStatusCopy(dropbox));
  const tone = $derived(syncStatusTone(dropbox));
  const label = $derived(copy.detail === "" ? copy.title : `${copy.title} ${copy.detail}`);
</script>

{#if dropbox.link === "on"}
  <button
    class="sync-status"
    class:is-warn={tone === "warn"}
    class:is-problem={tone === "problem"}
    type="button"
    aria-label={label}
    aria-haspopup="dialog"
    onclick={onclick}
  >
    <CloudSync class="icon icon-nav" aria-hidden="true" />
    <span class="sync-status-copy">
      {#key label}
        <span class="sync-status-text">
          <span class="sync-status-title">{copy.title}</span>
          {#if copy.detail}
            <span class="sync-status-detail">{copy.detail}</span>
          {/if}
        </span>
      {/key}
    </span>
    <span class="sync-status-dot" aria-hidden="true"></span>
  </button>
{/if}
