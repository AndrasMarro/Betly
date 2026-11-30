<script lang="ts">
  // Small stroke icons for the tank game (replace emojis); colour comes from the text (currentColor).
  // With text next to it leave `label` empty (icon is hidden from screen readers), alone give it a label.
  let { name, size = 18, label = '' }: { name: keyof typeof P; size?: number; label?: string } = $props();
  const P = {
    flag: '<path d="M5 21V4M5 4h12l-2.5 4 2.5 4H5"/>',
    users: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.4"/><path d="M17 14.5c2.5 0 4.5 2 4.5 5"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>',
    tank: '<rect x="3" y="14" width="18" height="6" rx="3"/><rect x="7" y="8.5" width="9" height="5.5" rx="1.5"/><path d="M16 11h6"/>',
    versus: '<path d="M4 4l9 9M13 13l-2.5 2.5 2 2 2.5-2.5M20 4l-9 9M11 13l2.5 2.5-2 2-2.5-2.5"/>',
    rush: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
    duel: '<circle cx="6" cy="7" r="2.4"/><circle cx="6" cy="17" r="2.4"/><path d="M10 8l5 4-5 4"/><circle cx="19" cy="12" r="2.4"/>',
    mouse: '<rect x="6" y="3" width="12" height="18" rx="6"/><path d="M12 3v7M6 10h12"/>',
    bomb: '<circle cx="11" cy="14" r="6.5"/><path d="M15.5 9.5L18 7M18 7l1.5-3M18 7l3 .5"/>',
    warn: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.4"/>',
    spark: '<path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/>',
    coin: '<circle cx="12" cy="12" r="9"/><path d="M12 7v10M9.5 9.5c0-1 1-1.7 2.5-1.7s2.5.7 2.5 1.7-1 1.4-2.5 1.8-2.5.8-2.5 1.8 1 1.7 2.5 1.7 2.5-.7 2.5-1.7"/>',
    trophy: '<path d="M7 4h10v5a5 5 0 01-10 0z"/><path d="M7 6H4v2a3 3 0 003 3M17 6h3v2a3 3 0 01-3 3M12 14v4M8 21h8M10 18h4"/>',
    medal: '<circle cx="12" cy="15" r="5"/><path d="M8.5 11L6 3h4l2 4 2-4h4l-2.5 8"/>',
    book: '<path d="M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2z"/><path d="M4 19V5M9 8h6"/>',
    crown: '<path d="M3 18l1.5-10 4.5 5 3-7 3 7 4.5-5L21 18zM3 21h18"/>',
    'arrow-right': '<path d="M4 12h15M13 6l6 6-6 6"/>',
    home: '<path d="M3 11l9-8 9 8M5 9.5V21h14V9.5M10 21v-6h4v6"/>',
    replay: '<path d="M4 12a8 8 0 108-8H7M7 1l-3 3 3 3"/>',
    shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
    'shield-broken': '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M13 5l-3 5 4 2-3 6"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    exit: '<path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9"/>',
  };
</script>

<svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" role={label ? 'img' : undefined} aria-label={label || undefined} aria-hidden={label ? undefined : 'true'} style="flex:none;vertical-align:-0.18em">{@html P[name]}</svg>
