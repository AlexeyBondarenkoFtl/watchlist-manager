<script lang="ts">
  import { isScoreTag } from "$lib/filters";

  let { tags }: { tags: string[] } = $props();

  function scoreOf(tag: string): number | null {
    if (!isScoreTag(tag)) {
      return null;
    }
    return Number(tag.slice(0, tag.indexOf("/")));
  }
</script>

<span class="tags">
  {#each tags as tag}
    {@const score = scoreOf(tag)}
    <span class={score === null ? "tag" : `tag rating rating-${score}`}>{tag}</span>
  {/each}
</span>
