<script lang="ts">
  import X from "@lucide/svelte/icons/x";
  import type { Movie, Rarity } from "$lib/api";
  import { rarityBands } from "$lib/rarityLabels";
  import RarityMark from "$lib/RarityMark.svelte";

  const scores = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

  let {
    selected,
    score,
    chosen,
    rarityName,
    onscore,
    onrarity,
    onclearscore,
    onclearrarity,
  }: {
    selected: Movie | null;
    score: number | null;
    chosen: Rarity | null;
    rarityName: string;
    onscore: (value: number) => void;
    onrarity: (id: Rarity) => void;
    onclearscore: () => void;
    onclearrarity: () => void;
  } = $props();
</script>

<div class="rate-controls">
  <div class="rate-block">
    <p class="rate-caption">Оценка</p>
    <div class="rate-keys">
      <div class="score-switch" role="group" aria-label="Оценка">
        {#each scores as value (value)}
          <button
            class="score-key score-key-{value}"
            type="button"
            aria-pressed={score === value}
            disabled={selected === null}
            onclick={() => onscore(value)}
          >
            {value}
          </button>
        {/each}
      </div>
      <button
        class="rate-clear"
        type="button"
        aria-label="Убрать оценку"
        disabled={selected === null || score === null}
        onclick={onclearscore}
      >
        <X class="icon" aria-hidden="true" />
      </button>
    </div>
  </div>
  <div class="rate-block">
    <div class="rate-block-head">
      <p class="rate-caption">Редкость</p>
      <p class="rarity-current">{rarityName}</p>
    </div>
    <div class="rate-keys">
      <div class="rarity-switch" role="group" aria-label="Редкость">
        {#each rarityBands as band (band.id)}
          <button
            class="rarity-key"
            type="button"
            data-rarity={band.id}
            aria-pressed={chosen === band.id}
            aria-label={band.label}
            disabled={selected === null}
            onclick={() => onrarity(band.id)}
          >
            <RarityMark rarity={band.id} />
          </button>
        {/each}
      </div>
      <button
        class="rate-clear"
        type="button"
        aria-label="Убрать редкость"
        disabled={selected === null || chosen === null}
        onclick={onclearrarity}
      >
        <X class="icon" aria-hidden="true" />
      </button>
    </div>
  </div>
</div>
