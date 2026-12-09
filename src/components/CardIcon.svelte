<script lang="ts" module>
  export type IconName = 'energy' | 'token' | 'shard' | 'credits' | 'pack' | 'album' | 'trade' | 'market' | 'lucky' | 'quest' | 'clock' | 'guide' | 'check' | 'lock' | 'gift' | 'spark' | 'weapon' | 'key' | 'showroom' | 'trophy' | 'duel' | 'bazaar';
</script>

<script lang="ts">
  // Line icons for the card section (24-grid, currentColor). Decorative unless a label is given.
  let { name, size = 18, label }: { name: IconName; size?: number; label?: string } = $props();
</script>

<svg class="ci" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : 'true'}>
  {#if name === 'energy'}<path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H12L13 2Z" fill="currentColor" fill-opacity=".18" />
  {:else if name === 'token'}<circle cx="12" cy="12" r="9" fill="currentColor" fill-opacity=".14" /><path d="M8 10h7l-2-2M16 14H9l2 2" />
  {:else if name === 'shard'}<path d="M12 2.5 19 9l-7 12.5L5 9l7-6.5Z" fill="currentColor" fill-opacity=".16" /><path d="M5 9h14M12 2.5 9.5 9l2.5 12.5L14.5 9 12 2.5" />
  {:else if name === 'credits'}<g stroke="none"><circle cx="12" cy="12" r="9.5" fill="#d8a640" /><circle cx="12" cy="12" r="9.5" fill="none" stroke="#fff8" stroke-width="3" stroke-dasharray="3.1 4.36" /><circle cx="12" cy="12" r="5.6" fill="#1d1505" fill-opacity=".22" /><circle cx="12" cy="12" r="5.6" fill="none" stroke="#1d1505" stroke-opacity=".45" stroke-width="1" /></g>
  {:else if name === 'pack'}<path d="M6 3h12l-1 3 1 3v12H6V9l1-3-1-3Z" /><path d="M6 9h12M10 14l2-2 2 2-2 2-2-2Z" />
  {:else if name === 'album'}<rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 3v18M11.5 8h5M11.5 12h5" />
  {:else if name === 'trade'}<path d="M4 8h13l-3-3M20 16H7l3 3" />
  {:else if name === 'market'}<path d="M3 10 5 4h14l2 6" /><path d="M3 10c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 3 3s3-1.3 3-3M5 13v7h14v-7" /><path d="M10 20v-4h4v4" />
  {:else if name === 'lucky'}<rect x="3" y="6" width="9" height="13" rx="1.5" transform="rotate(-10 7.5 12.5)" /><rect x="11" y="4" width="9" height="13" rx="1.5" transform="rotate(8 15.5 10.5)" fill="currentColor" fill-opacity=".14" /><path d="m15.6 8.3.6 1.3 1.4.2-1 1 .2 1.4-1.2-.7-1.3.6.3-1.4-1-1 1.4-.1.6-1.3Z" />
  {:else if name === 'quest'}<path d="M9 5h10M9 12h10M9 19h10" /><path d="m3.5 5 1.2 1.2L7 4M3.5 12l1.2 1.2L7 11" /><circle cx="5" cy="19" r="1.4" />
  {:else if name === 'clock'}<circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
  {:else if name === 'guide'}<circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01" />
  {:else if name === 'check'}<path d="m5 12.5 4.5 4.5L19 7.5" />
  {:else if name === 'lock'}<rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" />
  {:else if name === 'gift'}<rect x="4" y="9" width="16" height="12" rx="1.5" /><path d="M3 9h18M12 9v12M12 9c-1.5-3-5-4-5-1.5S10 9 12 9Zm0 0c1.5-3 5-4 5-1.5S14 9 12 9Z" />
  {:else if name === 'key'}<circle cx="8" cy="12" r="4" fill="currentColor" fill-opacity=".16" /><path d="M12 12h9M18 12v3M21 12v2" />
  {:else if name === 'weapon'}<path d="M3 13h3l1-3h12l2 2-2 2H10l-1 5H6l1-4H3v-2Z" fill="currentColor" fill-opacity=".14" /><path d="M13 14v2h-3" />
  {:else if name === 'trophy'}<path d="M8 4h8v5a4 4 0 0 1-8 0V4Z" fill="currentColor" fill-opacity=".16" /><path d="M8 6H4.5c0 3 1.5 4.5 3.7 4.8M16 6h3.5c0 3-1.5 4.5-3.7 4.8M12 13v4M8.5 20h7M10 17h4v3h-4z" />
  {:else if name === 'showroom'}<path d="M7 21h10M9 21v-3h6v3" /><path d="M12 3v3M6.5 6.5l1.8 1.8M17.5 6.5l-1.8 1.8" /><rect x="8.5" y="9" width="7" height="9" rx="1.2" fill="currentColor" fill-opacity=".14" />
  {:else if name === 'duel'}<path d="M4 4l11 11M20 4 9 15M6 14l4 4M18 14l-4 4M5 19l3-3M19 19l-3-3" />
  {:else if name === 'bazaar'}<path d="M4 9 5.5 4h13L20 9" /><path d="M4 9c0 1.4 1.1 2.5 2.5 2.5S9 10.4 9 9c0 1.4 1.1 2.5 3 2.5s3-1.1 3-2.5c0 1.4 1.1 2.5 2.5 2.5S20 10.4 20 9M6 11.5V14M18 11.5V14" /><path d="M3 14h18v2H3zM5 16v4M19 16v4" fill="currentColor" fill-opacity=".14" /><path d="M9 18.5h6" />
  {:else if name === 'spark'}<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18" />
  {/if}
</svg>

<style>
  .ci { flex: none; display: inline-block; vertical-align: -0.2em; }
</style>
