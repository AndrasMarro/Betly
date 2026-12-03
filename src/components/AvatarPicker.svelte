<script lang="ts">
  // Profile picture chooser (content only, fills its parent). Google accounts only.
  import { settings } from '../lib/state.svelte';
  import { account, setAvatar, uploadAvatar } from '../lib/account.svelte';
  import { collection, loadCollection } from '../lib/cards.svelte';
  import { CARD_SET_1 } from '../lib/cardSet1';
  import Avatar from './Avatar.svelte';

  let { onclose }: { onclose: () => void } = $props();
  const AV = Object.fromEntries(Object.entries(import.meta.glob('../assets/avatars/*.webp', { eager: true, import: 'default' })).map(([k, v]) => [k.split('/').pop()!.replace('.webp', ''), v as string]));
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  const RANK: Record<string, number> = { gold: 0, ultra: 1, holo: 2, uncommon: 3, common: 4, variant: 5 };

  let file = $state<HTMLInputElement>(), q = $state(''), busy = $state(false), pmsg = $state('');
  const ok = $derived(!!account.user && !account.user.guest);
  $effect(() => { if (ok) loadCollection(); });
  const mine = $derived(CARD_SET_1.filter((c) => (collection.qty[c.id] ?? 0) > 0).sort((a, b) => RANK[a.rarity] - RANK[b.rarity] || a.no - b.no));
  const shown = $derived(mine.filter((c) => !q.trim() || c.name.join(' ').toLowerCase().includes(q.trim().toLowerCase())));
  async function choose(card: string | null) { pmsg = ''; const e = await setAvatar(card); if (e) pmsg = e; else onclose(); }
  async function onFile(e: Event) {
    const inp = e.currentTarget as HTMLInputElement, f = inp.files?.[0];
    inp.value = '';
    if (!f || busy) return;
    busy = true; pmsg = '';
    const err = await uploadAvatar(f);
    busy = false;
    if (err) pmsg = err; else onclose();
  }
</script>

<div class="view">
  <header class="ph">
    <button class="btn icon sm ghost" onclick={onclose} aria-label={L('Zurück', 'Back')}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7" /></svg></button>
    <h2>{L('Profilbild', 'Profile picture')}</h2>
    <span></span>
  </header>
  {#if ok}
    <div class="prow">
      <button class="opt" class:on={!account.user!.avatarCard && !account.user!.upload} onclick={() => choose(null)}>
        <Avatar google={account.user!.picReady ? account.user!.avatar : null} name={settings.name} size={44} />
        <span>{account.user!.avatar ? L('Google-Bild', 'Google picture') : L('Initiale', 'Initial')}</span>
      </button>
      <button class="btn sm up" disabled={busy} onclick={() => file?.click()}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4M7 9l5-5 5 5M5 20h14" /></svg>
        {busy ? '…' : L('Eigenes Bild hochladen', 'Upload your own picture')}
      </button>
      <input bind:this={file} type="file" accept="image/*" hidden onchange={onFile} />
    </div>
    <label class="fld"><span class="ic" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="11" cy="11" r="7" /><path d="M16.5 16.5L21 21" /></svg></span>
      <input bind:value={q} placeholder={L('Karte suchen', 'Search cards')} aria-label={L('Karte suchen', 'Search cards')} /></label>
    {#if pmsg}<p class="small accent" role="alert">{pmsg}</p>{/if}
    {#if !collection.loaded}<p class="small muted">…</p>
    {:else if !mine.length}<p class="small muted">{L('Du besitzt noch keine Karten. Öffne ein Pack im Tresor.', 'You have no cards yet. Open a pack in the vault.')}</p>
    {:else if !shown.length}<p class="small muted">{L('Nichts gefunden.', 'Nothing found.')}</p>
    {:else}
      <div class="grid">
        {#each shown as c (c.id)}
          <button class="opt c" class:on={!account.user!.upload && account.user!.avatarCard === c.id} onclick={() => choose(c.id)} aria-label={c.name[settings.lang === 'de' ? 0 : 1]} title={c.name[settings.lang === 'de' ? 0 : 1]}>
            <img src={AV[c.id]} alt="" width="64" height="64" loading="lazy" />
          </button>
        {/each}
      </div>
    {/if}
  {:else}
    <p class="small muted">{L('Profilbild gibt es nur mit Konto: Mit Google anmelden.', 'A profile picture needs an account: sign in with Google.')}</p>
  {/if}
</div>

<style>
  .view { display: grid; gap: 14px; align-content: start; animation: vin .35s var(--spring-snappy) both; }
  @keyframes vin { from { opacity: 0; transform: translateX(18px); } }
  h2 { margin: 0; font-size: 1.3rem; letter-spacing: -0.03em; text-align: center; }
  .ph { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 8px; }
  .small { font-size: 0.82rem; margin: 0; }
  .muted { color: var(--muted); }
  .accent { color: var(--accent); }
  .prow { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .up { display: inline-flex; align-items: center; gap: 8px; }
  .fld { display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 0 12px; border: 1px solid var(--line-2); border-radius: 999px; background: var(--bg); transition: border-color 0.2s, box-shadow 0.2s; }
  .fld:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 28%, transparent); }
  .fld .ic { display: grid; color: var(--muted); }
  .fld input { flex: 1; min-width: 0; min-height: 40px; padding: 0; border: 0; background: none; outline: 0; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(72px, 1fr)); gap: 8px; max-height: min(52dvh, 420px); overflow-y: auto; padding: 4px; justify-items: center; }
  .opt { display: inline-flex; align-items: center; gap: 8px; border: 2px solid transparent; background: none; color: var(--text); border-radius: 999px; padding: 3px; line-height: 0; font: inherit; font-size: 0.85rem; transition: transform 0.2s var(--ease-snap); }
  .opt span { line-height: 1.2; padding-right: 8px; }
  .opt.c { border-radius: 50%; }
  .opt.on { border-color: var(--accent); }
  .opt:active { transform: scale(0.94); }
  @media (hover: hover) { .opt:hover { transform: scale(1.06); } }
  .opt.c img { width: 64px; height: 64px; border-radius: 50%; object-fit: cover; display: block; }
  @media (prefers-reduced-motion: reduce) { .opt { transition: none; } .view { animation: vfade .2s linear both; } @keyframes vfade { from { opacity: 0; } } }
</style>
