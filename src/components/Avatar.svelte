<script lang="ts">
  // Round profile picture: card crop, else Google picture, else initial; optional shop frame (styles in app.css .pfp).
  const ART = Object.fromEntries(
    Object.entries(import.meta.glob('../assets/cards/*.webp', { eager: true, import: 'default' }))
      .map(([k, v]) => [k.split('/').pop()!.replace('.webp', ''), v as string])
  );
  let { avatar = null, google = null, name, frame = null, size = 32 }: { avatar?: string | null; google?: string | null; name: string; frame?: string | null; size?: number } = $props();
  let bad = $state(false);
  const src = $derived((avatar && ART[avatar]) || (google && !bad ? google : ''));
  const card = $derived(!!(avatar && ART[avatar]));
</script>

<i class="av pfp {frame?.startsWith('frame-') ? frame : ''}" style:--s="{size}px">
  {#if src}<img {src} alt="" class:card referrerpolicy="no-referrer" draggable="false" onerror={() => (bad = true)} />{:else}{(name.trim()[0] ?? '?').toUpperCase()}{/if}
</i>

<style>
  .av { width: var(--s); height: var(--s); flex: none; display: grid; place-items: center; overflow: hidden; font-style: normal; font-weight: 600; font-size: calc(var(--s) * 0.42); background: var(--text); color: var(--bg); }
  img { width: 100%; height: 100%; object-fit: cover; display: block; }
  img.card { object-position: 50% 12%; transform: scale(1.5); transform-origin: 50% 25%; }
</style>
