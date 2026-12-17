<script lang="ts">
  import type { Rarity } from "$lib/api";

  let { rarity }: { rarity: Rarity } = $props();
</script>

<svg class="rarity-mark" viewBox="0 0 64 64" aria-hidden="true">
  {#if rarity === "common"}
    <circle cx="32" cy="32" r="22" fill="none" stroke="currentColor" stroke-width="8" />
  {:else if rarity === "uncommon"}
    <path
      d="M32 8 56 32 32 56 8 32Z"
      fill="none"
      stroke="currentColor"
      stroke-width="8"
      stroke-linejoin="round"
    />
  {:else if rarity === "rare"}
    <path d="M32 4 38.5 25.5 60 32 38.5 38.5 32 60 25.5 38.5 4 32 25.5 25.5Z" fill="currentColor" />
  {:else if rarity === "holo_rare"}
    <path d="M32 4 40 24 60 32 40 40 32 60 24 40 4 32 24 24Z" fill="currentColor" />
  {:else if rarity === "ultra_rare"}
    <path
      d="M32 5 39 23.4 58.8 24.8 44 38.4 48.6 58 32 48 15.4 58 20 38.4 5.2 24.8 25 23.4Z"
      fill="currentColor"
    />
  {:else}
    <circle cx="32" cy="32" r="21" fill="none" stroke="currentColor" stroke-width="7" />
    <path d="M32 20 35.2 28.8 44 32 35.2 35.2 32 44 28.8 35.2 20 32 28.8 28.8Z" fill="currentColor" />
  {/if}
</svg>
