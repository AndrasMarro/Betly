<script lang="ts">
  // Seltenheits-Marke: 1 / 1 / 2 / 3 Kristalle, bei Gold eine Krone. size = Höhe (px oder CSS-Länge, z. B. '6cqw').
  let { rarity, size = 16 }: { rarity: string; size?: number | string } = $props();
  type Tone = [string, string, string]; // hell, mittel, dunkel
  const TONES: Record<string, Tone> = {
    common: ['#eef1f4', '#b4bcc6', '#7b8592'],
    uncommon: ['#9ff5d4', '#27bf94', '#0d7a6a'],
    holo: ['#a9c6ff', '#5b7cf0', '#3a3fb0'],
    ultra: ['#ffc2f2', '#c04cf0', '#6f2bb8'],
  };
  const kind = $derived(rarity === 'variant' ? 'ultra' : rarity);
  const n = $derived(kind === 'holo' ? 2 : kind === 'ultra' ? 3 : 1);
  const tone = $derived(TONES[kind] ?? TONES.common);
  const vbw = $derived(kind === 'gold' ? 24 : 16 + (n - 1) * 13);
  const h = $derived(typeof size === 'number' ? size + 'px' : size);
</script>

{#snippet gem(x: number, t: Tone)}
  <g transform="translate({x} 0)" stroke="#0007" stroke-width=".6" stroke-linejoin="round">
    <path d="M4 1.5H12L10 5.5H6Z" fill={t[0]}/>
    <path d="M.5 5.5L4 1.5L6 5.5Z" fill={t[1]}/>
    <path d="M15.5 5.5L12 1.5L10 5.5Z" fill={t[2]}/>
    <path d="M.5 5.5H6L8 14.5Z" fill={t[1]}/>
    <path d="M6 5.5H10L8 14.5Z" fill={t[0]}/>
    <path d="M10 5.5H15.5L8 14.5Z" fill={t[2]}/>
    {#if kind === 'ultra'}<path d="M4 1.5H8L5 5.5H3Z" fill="#fff" fill-opacity=".45" stroke="none"/>{/if}
  </g>
{/snippet}

<svg class="rm" viewBox="0 0 {vbw} 16" style="height:{h};aspect-ratio:{vbw}/16" role="img" aria-label={rarity}>
  {#if kind === 'gold'}
    <defs>
      <linearGradient id="rm-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff2a8"/><stop offset=".5" stop-color="#e8b53a"/><stop offset="1" stop-color="#a8721a"/></linearGradient>
    </defs>
    <g stroke="#5a3a06" stroke-width=".6" stroke-linejoin="round">
      <path d="M2 12.5L1 4.5L7 8.5L12 2.5L17 8.5L23 4.5L22 12.5Z" fill="url(#rm-gold)"/>
      <rect x="2" y="12.5" width="20" height="2.6" rx=".8" fill="url(#rm-gold)"/>
    </g>
    <circle cx="1" cy="4" r="1.5" fill="#ff5a6a" stroke="#5a3a06" stroke-width=".4"/>
    <circle cx="12" cy="2.2" r="1.7" fill="#5bd2ff" stroke="#5a3a06" stroke-width=".4"/>
    <circle cx="23" cy="4" r="1.5" fill="#ff5a6a" stroke="#5a3a06" stroke-width=".4"/>
    <circle cx="12" cy="10.2" r="1.3" fill="#7dffb4" stroke="#5a3a06" stroke-width=".4"/>
  {:else}
    {#each Array(n) as _, i}{@render gem(i * 13, tone)}{/each}
  {/if}
</svg>

<style>
  .rm { display: inline-block; vertical-align: middle; flex: none; overflow: visible; }
</style>
