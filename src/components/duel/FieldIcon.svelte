<script lang="ts">
  // Own line icons for the field group of a stage (24-grid, one stroke weight, currentColor), plus a crown for the bosses.
  let { name, size = 22, sw = 1.8 }: { name: string | null; size?: number; sw?: number } = $props();
</script>

<svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" stroke-width={sw} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  {#if name === 'tank'}<rect x="3" y="14" width="18" height="6" rx="3" /><path d="M7 14v-3.5h8V14M15 12h6M7 17h.01M12 17h.01M17 17h.01" />
  {:else if name === 'arcade'}<rect x="4" y="15" width="16" height="5" rx="2" /><path d="M12 15V9" /><circle cx="12" cy="6.5" r="2.5" /><path d="M8 17.5h.01M16 17.5h.01" />
  {:else if name === 'slot'}<rect x="3.5" y="5" width="17" height="14" rx="3" /><path d="M9.2 5v14M14.8 5v14M6.3 12h.01M12 12h.01M17.7 12h.01" />
  {:else if name === 'derby'}<path d="M6 20v-6a6 6 0 0 1 12 0v6h-3.5v-6a2.5 2.5 0 0 0-5 0v6H6Z" /><path d="M7.7 17h.01M16.3 17h.01" />
  {:else if name === 'cards'}<rect x="3.5" y="6" width="9" height="13" rx="1.8" transform="rotate(-9 8 12.5)" /><rect x="11" y="5" width="9" height="13" rx="1.8" transform="rotate(8 15.5 11.5)" /><path d="m15.5 8.8 2 2.7-2 2.7-2-2.7 2-2.7Z" />
  {:else if name === 'doodle'}<path d="m4 20 1-4L16 5l3 3L8 19l-4 1ZM14 7l3 3" /><path d="M12 20.5c1.2-1.2 2.2.8 3.5 0s2.2-.8 4.5 0" />
  {:else if name === 'crown'}<path d="M4 17 3.5 8 8.5 12 12 6l3.5 6 5-4-.5 9H4Z" /><path d="M5 20.5h14" />
  {:else}<path d="m12 3 7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3Z" /><path d="M12 8v7M9 11h6" />{/if}
</svg>
