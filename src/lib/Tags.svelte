<script lang="ts">
  let { tags, limit }: { tags: string[]; limit?: number } = $props();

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

  // A compact card keeps every score and only a few of the other tags.
  function shown(tags: string[], limit: number | undefined): { tags: string[]; extra: number } {
    if (limit === undefined) {
      return { tags, extra: 0 };
    }
    const ratings = tags.filter((tag) => scores.has(tag));
    const rest = tags.filter((tag) => !scores.has(tag));
    return {
      tags: [...ratings, ...rest.slice(0, limit)],
      extra: Math.max(0, rest.length - limit),
    };
  }

  const view = $derived(shown(tags, limit));
</script>

<span class="tags">
  {#each view.tags as tag}
    {@const score = scoreOf(tag)}
    <span class={score === null ? "tag" : `tag rating rating-${score}`}>{tag}</span>
  {/each}
  {#if view.extra > 0}
    <span class="tag tag-more">+{view.extra}</span>
  {/if}
</span>
