<script lang="ts">
  // Round profile picture (card pictures: square crops made by scripts/avatar_crops.py): own upload, else card crop, else Google picture, else initial; optional shop frame (styles in app.css .pfp) and online dot.
  import { uploadUrl } from '../lib/account.svelte';
  const ART = Object.fromEntries(
    Object.entries(import.meta.glob('../assets/avatars/*.webp', { eager: true, import: 'default' }))
      .map(([k, v]) => [k.split('/').pop()!.replace('.webp', ''), v as string])
  );
  let { avatar = null, google = null, upload = null, name, frame = null, size = 32, online = null }: { avatar?: string | null; google?: string | null; upload?: string | null; name: string; frame?: string | null; size?: number; online?: boolean | null } = $props();
  let bad = $state(''); // the url that failed to load: only that one falls back, a new url gets its chance
  const card = $derived(!upload && !!(avatar && ART[avatar]));
  const src = $derived(upload ? uploadUrl(upload) : card ? ART[avatar!] : (google ?? ''));
  const ok = $derived(!!src && src !== bad);
</script>

<span class="aw" style:--s="{size}px">
  <i class="av pfp {frame?.startsWith('frame-') ? frame : ''}">
    {#if ok}<img {src} alt="" class:card referrerpolicy="no-referrer" draggable="false" onerror={() => (bad = src)} />{:else}{(name.trim()[0] ?? '?').toUpperCase()}{/if}
  </i>
  {#if online !== null}<b class="dot" class:on={online} title={online ? 'Online' : 'Offline'}></b>{/if}
</span>

<style>
  .aw { position: relative; display: inline-block; flex: none; width: var(--s); height: var(--s); line-height: 0; }
  .av { width: 100%; height: 100%; display: grid; place-items: center; overflow: hidden; font-style: normal; font-weight: 600; font-size: calc(var(--s) * 0.42); line-height: 1; background: var(--text); color: var(--bg); }
  img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .dot { position: absolute; right: 0; bottom: 0; width: max(9px, calc(var(--s) * 0.26)); height: max(9px, calc(var(--s) * 0.26)); border-radius: 50%; background: var(--muted); border: 2px solid var(--bg-2); opacity: 0.6; }
  .dot.on { background: #34d17b; opacity: 1; }
</style>
