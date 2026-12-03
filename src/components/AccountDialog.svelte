<script lang="ts">
  // Account dialog: profile (picture, name, showcase) and friends. Opens with ui.account.
  import { settings, wallet, ui, fmt } from '../lib/state.svelte';
  import { t } from '../lib/i18n';
  import { account, signIn, signOut, deleteAccount, exportData, setAvatar, uploadAvatar, saveShowcase, renameTo, nameInfo, nameError } from '../lib/account.svelte';
  import { myFriendCode, friendList, loadFriends } from '../lib/ranks.svelte';
  import { collection, loadCollection } from '../lib/cards.svelte';
  import { CARD_SET_1 } from '../lib/cardSet1';
  import { WEAPONS, RCOLOR } from '../lib/weapons.svelte';
  import Avatar from './Avatar.svelte';
  import SegTabs from './SegTabs.svelte';
  import Friends from './Friends.svelte';
  import PopMenu from './PopMenu.svelte';

  const img = (m: Record<string, unknown>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k.split('/').pop()!.replace('.webp', ''), v as string]));
  const CARDS = img(import.meta.glob('../assets/cards/*.webp', { eager: true, import: 'default' }));
  const AV = img(import.meta.glob('../assets/avatars/*.webp', { eager: true, import: 'default' }));
  const SHOTS = img(import.meta.glob('../assets/cases/*.webp', { eager: true, import: 'default' }));
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);

  let acct: HTMLDialogElement, file = $state<HTMLInputElement>();
  let showMail = $state(false), myCode = $state(''), tab = $state<'profile' | 'friends'>('profile');
  let pick = $state(false), q = $state(''), busy = $state(false), pmsg = $state('');
  let flash = $state(''), ft: ReturnType<typeof setTimeout>;
  const say = (m: string) => { flash = m; clearTimeout(ft); ft = setTimeout(() => (flash = ''), 2200); };
  const friendsN = $derived(friendList.list?.filter((f) => f.state === 'friend').length ?? 0);
  const reqN = $derived(friendList.list?.filter((f) => f.state === 'incoming').length ?? 0);

  $effect(() => { if (ui.account) acct.showModal(); else acct.close(); });
  $effect(() => { if (!ui.account) { showMail = false; pick = false; tab = 'profile'; editing = false; pmsg = ''; q = ''; } });
  $effect(() => { if (ui.account && account.user && !account.user.guest) { myFriendCode().then((c) => (myCode = c ?? '')); loadCollection(); loadFriends(); } });

  // ---- name: free once per 7 days, else 10 000 credits ----
  const PRICE = 10_000;
  let editing = $state(false), nameDraft = $state(''), nameMsg = $state(''), nameBusy = $state(false), sure = $state(false), nowT = $state(Date.now());
  const isFree = $derived(nameInfo.free <= nowT);
  const freeAt = $derived(new Date(nameInfo.free).toLocaleString(settings.lang === 'de' ? 'de-CH' : 'en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }));
  function editName() { nameDraft = settings.name; nameMsg = ''; sure = false; nowT = Date.now(); editing = true; }
  async function saveName(pay: boolean) {
    const n = nameDraft.trim();
    if (nameBusy || n.length < 2) { nameMsg = nameError('name'); return; }
    if (pay && !sure) { sure = true; return; }
    nameBusy = true;
    const e = await renameTo(n, pay);
    nameBusy = false; sure = false;
    if (e) { nameMsg = nameError(e); nowT = Date.now(); if (e === 'cooldown') nowT = 0; } else { editing = false; say(L('Name geändert', 'Name changed')); }
  }

  // ---- picture ----
  const RANK: Record<string, number> = { gold: 0, ultra: 1, holo: 2, uncommon: 3, common: 4, variant: 5 };
  // only cards in the collection (qty > 0), rarest first
  const mine = $derived(CARD_SET_1.filter((c) => (collection.qty[c.id] ?? 0) > 0).sort((a, b) => RANK[a.rarity] - RANK[b.rarity] || a.no - b.no));
  const find = (c: { name: string[] }, s: string) => !s.trim() || c.name.join(' ').toLowerCase().includes(s.trim().toLowerCase());
  const shown = $derived(mine.filter((c) => find(c, q)));
  async function choose(card: string | null) { pmsg = ''; const e = await setAvatar(card); if (e) pmsg = e; else pick = false; }
  async function onFile(e: Event) {
    const inp = e.currentTarget as HTMLInputElement, f = inp.files?.[0];
    inp.value = '';
    if (!f || busy) return;
    busy = true; pmsg = '';
    const err = await uploadAvatar(f);
    busy = false;
    if (err) pmsg = err; else pick = false;
  }
  async function copyTag() {
    const v = `${settings.name}#${myCode}`;
    try { await navigator.clipboard.writeText(v); say(L('Kopiert', 'Copied')); } catch { say(v); }
  }
  async function share() {
    const v = `${location.origin}${location.pathname}#/friend/${myCode}`;
    try { await navigator.clipboard.writeText(v); say(L('Link kopiert', 'Link copied')); } catch { say(myCode); }
  }

  // ---- showcase: shown here only, edited in the showroom ----
  const scIds = $derived(account.user?.showCards ?? []), swIds = $derived(account.user?.showWeapons ?? []);
  const toShowroom = () => { ui.account = false; location.hash = '#/showroom'; };
  const picking = $derived(pick && !!account.user && !account.user.guest);
</script>

<dialog class="ad" bind:this={acct} onclose={() => (ui.account = false)} onclick={(e) => e.target === acct && (ui.account = false)}>
  <div class="dlg">
    {#if picking}
      <div class="view">
        <header class="ph">
          <button class="btn icon sm ghost" onclick={() => { pick = false; q = ''; pmsg = ''; }} aria-label={L('Zurück', 'Back')}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7" /></svg></button>
          <h2>{L('Profilbild', 'Profile picture')}</h2>
          <button class="btn icon sm ghost" onclick={() => (ui.account = false)} aria-label={t('close')}>×</button>
        </header>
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
        <label class="fld q"><span class="ic" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="11" cy="11" r="7" /><path d="M16.5 16.5L21 21" /></svg></span>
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
      </div>
    {:else}
    <div class="view">
    <header><h2>{t('acc.title')}</h2>
      <span class="hbtns">
        {#if account.user && !account.user.guest}
          <PopMenu label={t('acc.menu')}>
            {#snippet children(close)}
              <button class="mi" role="menuitem" onclick={() => (showMail = !showMail)}>
                {t('acc.email')}: <span class="mono">{showMail ? account.user!.email : '••••••@••••'}</span>
              </button>
              <button class="mi" role="menuitem" onclick={() => { close(); exportData(); }}>{t('acc.export')}</button>
              <button class="mi" role="menuitem" disabled={account.busy} onclick={signOut}>{t('acc.signOut')}</button>
              <button class="mi danger" role="menuitem" disabled={account.busy} onclick={deleteAccount}>{t('acc.delete')}</button>
            {/snippet}
          </PopMenu>
        {/if}
        <button class="btn icon sm ghost" onclick={() => (ui.account = false)} aria-label={t('close')}>×</button></span></header>
    {#if account.user && !account.user.guest}
      <div class="who">
        <button class="avb" onclick={() => (pick = true)} aria-label={L('Bild ändern', 'Change picture')}>
          <Avatar avatar={account.user.avatarCard} upload={account.user.upload} google={account.user.picReady ? account.user.avatar : null} name={settings.name} frame={account.user.frame} size={72} />
          <span class="edit" aria-hidden="true"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z" /></svg></span>
        </button>
        <div class="id">
          <button class="tagb" disabled={!myCode} onclick={copyTag} aria-label={L('Tag kopieren', 'Copy tag')} title={L('Tag kopieren', 'Copy tag')}>
            <strong class="tag">{settings.name}<span class="muted">#{myCode || '…'}</span></strong>
          </button>
          {#if flash}<span class="flash" role="status">{flash}</span>{/if}
        </div>
        <button class="btn icon sm share" disabled={!myCode} onclick={share} aria-label={L('Link teilen', 'Share link')} title={L('Link teilen', 'Share link')}>
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 10 18.7l1-1" /></svg>
        </button>
      </div>
      <div class="tabs"><SegTabs items={[{ id: 'profile', label: L('Profil', 'Profile') }, { id: 'friends', label: L('Freunde', 'Friends'), badge: reqN ? `${friendsN} · +${reqN}` : friendsN }]} value={tab} onpick={(id) => (tab = id as typeof tab)} /></div>
      {#if tab === 'profile'}
        <section class="sec">
          <h3>{L('Name', 'Name')}</h3>
          {#if !editing}
            <div class="nrow">
              <span class="small muted">{isFree ? L('Name gratis änderbar', 'Name can be changed for free') : `${L('Gratis wieder ab', 'Free again from')} ${freeAt}`}</span>
              <button class="btn sm" onclick={editName}>{L('Name ändern', 'Change name')}</button>
            </div>
          {:else}
            <form class="nform" onsubmit={(e) => { e.preventDefault(); saveName(!isFree); }}>
              <label class="fld"><span class="ic" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg></span>
                <input bind:value={nameDraft} maxlength="20" minlength="2" aria-label={t('settings.name')} autocomplete="nickname" oninput={() => { nameMsg = ''; sure = false; }} />
              </label>
              {#if !isFree}<p class="small muted">{L('Gratis wieder ab', 'Free again from')} {freeAt}</p>{/if}
              <div class="nbtn">
                {#if isFree}
                  <button class="btn primary" disabled={nameBusy || nameDraft.trim().length < 2}>{L('Speichern', 'Save')}</button>
                {:else}
                  <button class="btn primary" disabled={nameBusy || nameDraft.trim().length < 2 || wallet.balance < PRICE}>{#if sure}{L('Ja, bezahlen:', 'Yes, pay:')}{:else}{L('Für', 'For')}{/if} {fmt(PRICE, true)} <span class="chip" data-v="1000" style="--size:16px"></span> {#if !sure}{L('ändern', 'change')}{/if}</button>
                {/if}
                <button type="button" class="btn ghost" onclick={() => (editing = false)}>{L('Abbrechen', 'Cancel')}</button>
              </div>
              {#if nameMsg}<p class="small accent" role="alert">{nameMsg}</p>{/if}
            </form>
          {/if}
        </section>
        <section class="sec">
          <h3>Showcase</h3>
          {#if scIds.length || swIds.length}
            <div class="prev">
              {#each scIds as id}<img class="pcard" src={CARDS[id]} alt="" />{/each}
              {#each swIds as id}<img class="pweap" src={SHOTS[id]} alt="" style:--rc={RCOLOR[WEAPONS.find((w) => w.id === id)?.rarity ?? 0]} />{/each}
            </div>
          {:else}<p class="small muted">{L('Noch nichts im Showcase.', 'Nothing in your showcase yet.')}</p>{/if}
          <button class="lnk" onclick={toShowroom}>{L('Im Showroom bearbeiten', 'Edit in the showroom')} →</button>
        </section>
        <p class="small muted">{t('acc.synced')}</p>
        <p class="small muted">{L('Freunde finden dich über deinen Tag (Name#Code).', 'Friends find you through your tag (Name#Code).')}</p>
      {:else}
        <Friends />
      {/if}
    {:else}
      <button type="button" class="btn google" disabled={account.busy} onclick={signIn}>
        <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
        {t('acc.google')}
      </button>
      <p class="small muted">{L('Profilbild und Freunde gibt es nur mit Konto: Mit Google anmelden.', 'Profile picture and friends need an account: sign in with Google.')}</p>
      <p class="small muted">{t('acc.why')}</p>
    {/if}
    {#if account.error}<p class="small accent">{t('acc.error')} ({account.error})</p>{/if}
    </div>
    {/if}
  </div>
</dialog>

<style>
  dialog.ad { width: min(560px, 94vw); max-height: min(92dvh, 900px); }
  .dlg { display: grid; gap: 18px; padding: 28px; min-height: 520px; align-content: start; }
  header { display: flex; justify-content: space-between; align-items: center; }
  h2 { margin: 0; font-size: 1.6rem; letter-spacing: -0.03em; }
  h3 { margin: 0; font-size: 0.78rem; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); font-weight: 600; }
  .small { font-size: 0.82rem; margin: 0; }
  .muted { color: var(--muted); margin: 0; }
  .accent { color: var(--accent); }
  .hbtns { display: flex; gap: 4px; }
  .mi { text-align: left; background: none; border: 0; color: var(--text); padding: 10px 12px; min-height: 44px; border-radius: 10px; font: inherit; font-size: 0.9rem; overflow-wrap: anywhere; }
  .mi:disabled { opacity: 0.4; }
  @media (hover: hover) { .mi:hover:not(:disabled) { background: var(--bg-2); } }
  .danger { color: var(--accent); }
  .google { display: inline-flex; align-items: center; justify-content: center; gap: 10px; width: 100%; min-height: 44px; }
  .who { display: flex; align-items: center; gap: 16px; }
  .id { position: relative; flex: 1; display: grid; min-width: 0; }
  .tag { font-size: 1.3rem; letter-spacing: -0.02em; overflow-wrap: anywhere; line-height: 1.15; }
  .tagb { border: 0; background: none; padding: 4px 0; text-align: left; color: inherit; border-radius: 8px; transition: transform 0.25s var(--spring-snappy); }
  .tagb:active:not(:disabled) { transform: scale(0.98); }
  /* floating note over the name: no layout shift */
  .flash { position: absolute; left: 0; bottom: calc(100% - 2px); pointer-events: none; font-size: 0.74rem; padding: 3px 10px; border-radius: 999px; background: var(--text); color: var(--bg); white-space: nowrap; animation: tip 0.25s var(--ease-snap) both; }
  @keyframes tip { from { opacity: 0; transform: translateY(4px); } }
  .share { flex: none; }
  .tabs { margin-top: -6px; }
  .tabs :global(.seg) { margin-top: 0; }
  .avb { position: relative; flex: none; padding: 4px; border: 0; background: none; border-radius: 50%; line-height: 0; transition: transform 0.25s var(--spring-snappy); }
  .avb:active { transform: scale(0.95); }
  @media (hover: hover) { .avb:hover { transform: scale(1.04); } }
  .edit { position: absolute; right: 2px; bottom: 2px; width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; background: var(--accent); color: #fff; border: 2px solid var(--bg); }
  .sec { display: grid; gap: 12px; padding: 16px; border-radius: 18px; background: var(--bg-2); }
  .nrow { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  .nform { display: grid; gap: 10px; animation: tip 0.25s var(--ease-snap) both; }
  .nbtn { display: flex; gap: 8px; flex-wrap: wrap; }
  .nbtn .primary { flex: 1; min-width: 0; white-space: normal; }
  .fld { display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 0 12px; border: 1px solid var(--line-2); border-radius: 999px; background: var(--bg); transition: border-color 0.2s, box-shadow 0.2s; }
  .fld:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 28%, transparent); }
  .fld .ic { display: grid; color: var(--muted); }
  .fld input { flex: 1; min-width: 0; min-height: 40px; padding: 0; border: 0; background: none; outline: 0; }
  .prow { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .up { display: inline-flex; align-items: center; gap: 8px; }
  .view { display: grid; gap: inherit; animation: vin .35s var(--spring-snappy) both; }
  @keyframes vin { from { opacity: 0; transform: translateX(18px); } }
  .ph { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 8px; }
  .ph h2 { font-size: 1.3rem; text-align: center; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(72px, 1fr)); gap: 8px; max-height: min(52dvh, 420px); overflow-y: auto; padding: 4px; justify-items: center; }
  .opt { display: inline-flex; align-items: center; gap: 8px; border: 2px solid transparent; background: none; color: var(--text); border-radius: 999px; padding: 3px; line-height: 0; font: inherit; font-size: 0.85rem; transition: transform 0.2s var(--ease-snap); }
  .opt span { line-height: 1.2; padding-right: 8px; }
  .opt.c { border-radius: 50%; }
  .opt.on { border-color: var(--accent); }
  .opt:active { transform: scale(0.94); }
  @media (hover: hover) { .opt:hover { transform: scale(1.06); } }
  .opt.c img { width: 64px; height: 64px; border-radius: 50%; object-fit: cover; display: block; }
  .prev { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .pcard { height: 64px; aspect-ratio: 5 / 7; object-fit: cover; border-radius: 6px; }
  .pweap { height: 48px; object-fit: contain; border-radius: 6px; border: 1px solid var(--rc, var(--line-2)); background: var(--bg); }
  .lnk { justify-self: start; border: 0; background: none; padding: 8px 0; min-height: 44px; color: var(--accent); font: inherit; font-size: .88rem; font-weight: 600; cursor: pointer; }
  @media (hover: hover) { .lnk:hover { text-decoration: underline; } }
  @media (max-width: 560px) { .dlg { padding: 20px 16px; gap: 14px; min-height: 0; } .sec { padding: 12px; } .tag { font-size: 1.15rem; } }
  @media (prefers-reduced-motion: reduce) { .avb, .opt, .nform, .tagb, .flash { animation: none; transition: none; } .view { animation: vfade .2s linear both; } @keyframes vfade { from { opacity: 0; } } }
</style>
