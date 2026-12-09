<script lang="ts">
  // Own little line icons for the field group of a stage (24-grid, currentColor), plus a crown for the bosses.
  let { name, size = 22 }: { name: string | null; size?: number } = $props();
</script>

<svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  {#if name === 'tank'}<path d="M5 13h14l1.5 3.5h-17L5 13Z" fill="currentColor" fill-opacity=".18" /><path d="M8 13v-3h7v3M15 11.5h5M4 19h16" />
  {:else if name === 'arcade'}<rect x="4" y="9" width="16" height="9" rx="4.5" fill="currentColor" fill-opacity=".14" /><path d="M8 11.5v4M6 13.5h4M15.5 12.2h.01M17.5 14.8h.01M9 9V6" />
  {:else if name === 'slot'}<rect x="4" y="5" width="16" height="14" rx="2.5" fill="currentColor" fill-opacity=".14" /><path d="M9.3 5v14M14.7 5v14M7 12h.01M12 12h.01M17 12h.01" />
  {:else if name === 'derby'}<path d="M3 17c2-1 3-5 6-5l2-4 2 1.5 3-.5 1 3c1.5.5 2.5 1.5 4 4H3Z" fill="currentColor" fill-opacity=".14" /><path d="M5 20h3M16 20h3M11 12l1 3" />
  {:else if name === 'cards'}<rect x="3.5" y="6" width="9" height="13" rx="1.5" transform="rotate(-9 8 12.5)" /><rect x="11" y="5" width="9" height="13" rx="1.5" transform="rotate(8 15.5 11.5)" fill="currentColor" fill-opacity=".16" /><path d="M15 9.5v3M13.5 11h3" />
  {:else if name === 'doodle'}<path d="M4 19c2-1.5 3-6 5-6s1 5 3.5 4.5S15 9 17 8" /><path d="m16 4 4 4-8 8-3.5.5L9 13l7-9Z" fill="currentColor" fill-opacity=".14" />
  {:else if name === 'crown'}<path d="M4 17 3.5 8 8.5 12 12 6l3.5 6 5-4-.5 9H4Z" fill="currentColor" fill-opacity=".22" /><path d="M5 20.5h14" />
  {:else}<path d="m12 4 2.3 5 5.4.6-4 3.7 1.1 5.4L12 16l-4.8 2.7 1.1-5.4-4-3.7 5.4-.6L12 4Z" fill="currentColor" fill-opacity=".14" />{/if}
</svg>
