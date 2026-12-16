<script lang="ts">
  let { tags }: { tags: string[] } = $props();

  // The same ten scores as `is_rating`. Spaces are already gone, and the score is already first.
  const scores = new Set([
    "1/10",
    "2/10",
    "3/10",
    "4/10",
    "5/10",
    "6/10",
    "7/10",
    "8/10",
    "9/10",
    "10/10",
  ]);

  function scoreOf(tag: string): number | null {
    if (!scores.has(tag)) {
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
