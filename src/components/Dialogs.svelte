<script lang="ts">
  import { settings, wallet, ui, claimBonus, bonusReadyIn, fmt, BROKE, type Theme } from '../lib/state.svelte';
  import { t } from '../lib/i18n';
  import { sfx } from '../lib/sfx';
  import Friends from './Friends.svelte';
  import DeckSelect from './DeckSelect.svelte';
  import { JASS, FULL } from '../lib/decks';
  import CardIcon from './CardIcon.svelte';
  import { shop, owns, loadShop } from '../lib/shop.svelte';
  import { account, signIn, signOut, deleteAccount, exportData, setAvatar } from '../lib/account.svelte';
  import { myFriendCode } from '../lib/ranks.svelte';
  import { collection, loadCollection } from '../lib/cards.svelte';
  import { CARD_SET_1 } from '../lib/cardSet1';
  import Avatar from './Avatar.svelte';
  import SegTabs from './SegTabs.svelte';
  import { renameTo, nameInfo, nameError } from '../lib/account.svelte';
  import { friendList, loadFriends } from '../lib/ranks.svelte';

  let credits: HTMLDialogElement, prefs: HTMLDialogElement, gate: HTMLDialogElement, acct: HTMLDialogElement;
  let draft = $state('');
  let now = $state(Date.now());
  let menu = $state(false), showMail = $state(false), myCode = $state(''), tab = $state<'profile' | 'friends'>('profile');
  $effect(() => { if (!ui.account) { menu = false; showMail = false; pick = false; tab = 'profile'; editing = false; } });
  const friendsN = $derived(friendList.list?.filter((f) => f.state === 'friend').length ?? 0);
  const reqN = $derived(friendList.list?.filter((f) => f.state === 'incoming').length ?? 0);
  // name change: free once per 7 days, else 10 000 credits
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
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  let pick = $state(false), q = $state(''), flash = $state(''), ft: ReturnType<typeof setTimeout>;
  const say = (m: string) => { flash = m; clearTimeout(ft); ft = setTimeout(() => (flash = ''), 3000); };
  $effect(() => { if (ui.account && account.user && !account.user.guest) { myFriendCode().then((c) => (myCode = c ?? '')); loadCollection(); loadFriends(); } });
  const RANK = { gold: 0, ultra: 1, holo: 2, uncommon: 3, common: 4 };
  const mine = $derived(CARD_SET_1.filter((c) => (collection.qty[c.id] ?? 0) > 0).sort((a, b) => RANK[a.rarity] - RANK[b.rarity] || a.no - b.no));
  const shown = $derived(mine.filter((c) => !q.trim() || c.name.join(' ').toLowerCase().includes(q.trim().toLowerCase())));
  async function choose(card: string | null) { const e = await setAvatar(card); if (e) say(e); else pick = false; }
  async function copyTag() {
    const v = `${settings.name}#${myCode}`;
    try { await navigator.clipboard.writeText(v); say(L('Kopiert', 'Copied')); } catch { say(v); }
  }
  async function share() {
    const v = `${location.origin}${location.pathname}#/friend/${myCode}`;
    try { await navigator.clipboard.writeText(v); say(L('Link kopiert', 'Link copied')); } catch { say(myCode); }
  }

  $effect(() => { if (ui.credits) credits.showModal(); else credits.close(); });
  $effect(() => { if (ui.settings) prefs.showModal(); else prefs.close(); });
  $effect(() => { if (ui.account) acct.showModal(); else acct.close(); });
  // the welcome screen's Google button: the notice counts as read, then off to Google
  function welcomeGoogle() {
    settings.accepted = true;
    signIn();
  }
  $effect(() => {
    if (ui.nameAsk) { draft = settings.name; gateErr = ''; if (!gate.open) gate.showModal(); }
    else if (gate.open) gate.close();
  });
  let gateErr = $state('');
  async function confirmName(e: SubmitEvent) {
    e.preventDefault();
    const n = draft.trim().slice(0, 20);
    if (!n || nameBusy) return;
    gateErr = '';
    if (n !== settings.name || ui.welcome) {
      nameBusy = true;
      const err = n === settings.name ? null : await renameTo(n); // the first change is free
      nameBusy = false;
      if (err && err !== 'net' && err !== 'login') { gateErr = nameError(err); if (err === 'cooldown') draft = settings.name; return; }
      if (err) settings.name = n; // offline: local name only, the server gets it with the next change
    }
    settings.accepted = true;
    ui.nameAsk?.(true);
  }
  $effect(() => {
    if (!ui.credits) return;
    const id = setInterval(() => (now = Date.now()), 1000);
    return () => clearInterval(id);
  });

  const wait = $derived(bonusReadyIn(now));
  const mmss = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
  function claim() {
    if (claimBonus()) sfx('win');
    now = Date.now();
  }
  const themes: Theme[] = ['noir', 'midnight', 'ivory', 'ember', 'jade'];
  const locked = (th: Theme) => (th === 'ember' || th === 'jade') && !owns('theme-' + th);
  $effect(() => { if (ui.settings && account.user && !account.user.guest) loadShop(); });
  // a saved theme that is not owned (any more) falls back; only once the shop answered, so offline nothing flips
  $effect(() => { if (shop.loaded && locked(settings.theme)) settings.theme = 'noir'; });
</script>

{#snippet google(onclick: () => void)}
    <button type="button" class="btn google" disabled={account.busy} {onclick}>
      <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
      {t('acc.google')}
    </button>
{/snippet}

{#snippet nameBox()}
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
{/snippet}

<svelte:window onclick={(e) => { if (menu && !(e.target as Element).closest?.('.mw')) menu = false; }} onkeydown={(e) => { if (e.key === 'Escape' && menu) { e.stopPropagation(); e.preventDefault(); menu = false; } }} />

<dialog bind:this={acct} onclose={() => (ui.account = false)} onclick={(e) => e.target === acct && (ui.account = false)}>
  <div class="dlg">
    <header><h2>{t('acc.title')}</h2>
      <span class="hbtns">
        {#if account.user && !account.user.guest}<span class="mw">
          <button class="btn icon sm ghost" onclick={() => (menu = !menu)} aria-label={t('acc.menu')} aria-expanded={menu} aria-haspopup="menu">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
          </button>
          {#if menu}
            <div class="menu" role="menu">
              <button class="mi" role="menuitem" onclick={() => (showMail = !showMail)}>
                {t('acc.email')}: <span class="mono">{showMail ? account.user.email : '••••••@••••'}</span>
              </button>
              <button class="mi" role="menuitem" onclick={() => { menu = false; exportData(); }}>{t('acc.export')}</button>
              <button class="mi" role="menuitem" disabled={account.busy} onclick={signOut}>{t('acc.signOut')}</button>
              <button class="mi danger" role="menuitem" disabled={account.busy} onclick={deleteAccount}>{t('acc.delete')}</button>
            </div>
          {/if}
        </span>{/if}
        <button class="btn icon sm ghost" onclick={() => (ui.account = false)} aria-label={t('close')}>×</button></span></header>
    {#if account.user && !account.user.guest}
      <div class="who">
        <button class="avb" onclick={() => (pick = !pick)} aria-label={L('Bild ändern', 'Change picture')} aria-expanded={pick}>
          <Avatar avatar={account.user.avatarCard} google={account.user.avatar} name={settings.name} frame={account.user.frame} size={64} />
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
      {#if tab === 'profile' && pick}
        <div class="picker">
          <div class="prow">
            <button class="opt" class:on={!account.user.avatarCard} onclick={() => choose(null)}>
              <Avatar google={account.user.avatar} name={settings.name} size={44} />
              <span>{account.user.avatar ? L('Google-Bild', 'Google picture') : L('Initiale', 'Initial')}</span>
            </button>
            {#if mine.length > 8}<input class="q" bind:value={q} placeholder={L('Karte suchen', 'Search cards')} aria-label={L('Karte suchen', 'Search cards')} />{/if}
          </div>
          {#if !collection.loaded}<p class="small muted">…</p>
          {:else if !mine.length}<p class="small muted">{L('Du besitzt noch keine Karten. Öffne ein Pack im Tresor.', 'You have no cards yet. Open a pack in the vault.')}</p>
          {:else}
            <div class="grid">
              {#each shown as c (c.id)}
                <button class="opt c" class:on={account.user.avatarCard === c.id} onclick={() => choose(c.id)} aria-label={c.name[settings.lang === 'de' ? 0 : 1]} title={c.name[settings.lang === 'de' ? 0 : 1]}>
                  <Avatar avatar={c.id} name={c.name[0]} size={52} />
                </button>
              {/each}
            </div>
          {/if}
        </div>
      {/if}
      {#if tab === 'profile'}
        {@render nameBox()}
        <p class="small muted">{t('acc.synced')}</p>
        <p class="small muted">{L('Freunde finden dich über deinen Tag (Name#Code).', 'Friends find you through your tag (Name#Code).')}</p>
      {:else}
        <Friends />
      {/if}
    {:else}
      {@render google(signIn)}
      <p class="small muted">{L('Profilbild und Freunde gibt es nur mit Konto: Mit Google anmelden.', 'Profile picture and friends need an account: sign in with Google.')}</p>
      <p class="small muted">{t('acc.why')}</p>
    {/if}
    {#if account.error}<p class="small accent">{t('acc.error')} ({account.error})</p>{/if}
  </div>
</dialog>

<dialog bind:this={credits} onclose={() => (ui.credits = false)} onclick={(e) => e.target === credits && (ui.credits = false)}>
  <div class="dlg">
    <header><h2>{t('credits.title')}</h2><button class="btn icon sm ghost" onclick={() => (ui.credits = false)} aria-label={t('close')}>×</button></header>
    <div class="bal">
      <span class="eyebrow">{t('credits.balance')}</span>
      <strong class="mono">{fmt(wallet.balance, true)}</strong>
    </div>
    <button class="btn primary big" disabled={wait > 0} onclick={claim}>
      {#if wait > 0}{t('credits.next')} <span class="mono">{mmss(wait)}</span>{:else}{t('credits.bonus')}{/if}
    </button>
    {#if wallet.balance < BROKE}<p class="small accent">{t('credits.broke')}</p>{/if}
    <p class="small muted">{t('credits.info')}</p>
    <dl class="stats">
      <div><dt>{t('credits.biggest')}</dt><dd class="mono">{fmt(wallet.biggestWin, true)}</dd></div>
      <div><dt>{t('credits.rounds')}</dt><dd class="mono">{fmt(wallet.rounds, true)}</dd></div>
    </dl>
  </div>
</dialog>

<dialog bind:this={prefs} onclose={() => (ui.settings = false)} onclick={(e) => e.target === prefs && (ui.settings = false)}>
  <div class="dlg">
    <header><h2>{t('settings.title')}</h2><button class="btn icon sm ghost" onclick={() => (ui.settings = false)} aria-label={t('close')}>×</button></header>
    <div class="field">{t('settings.name')}<b class="pname">{settings.name}</b>{@render nameBox()}</div>
    <div class="field">{t('settings.lang')}
      <div class="seg">
        <button class:on={settings.lang === 'de'} onclick={() => (settings.lang = 'de')}>Deutsch</button>
        <button class:on={settings.lang === 'en'} onclick={() => (settings.lang = 'en')}>English</button>
      </div>
    </div>
    <div class="field">{t('settings.theme')}
      <div class="themes">
        {#each themes as th}
          {@const lk = locked(th)}
          <div class="thc">
            <button class="th" data-theme={th} class:on={settings.theme === th} class:lk disabled={lk} onclick={() => (settings.theme = th)}>
              <span class="sw">{#if lk}<CardIcon name="lock" size={16} />{/if}</span>{t(('theme.' + th) as any)}
            </button>
            {#if lk}<a class="shoplink" href="#/shop" onclick={() => (ui.settings = false)}>{settings.lang === 'de' ? 'Im Laden' : 'In the shop'}</a>{/if}
          </div>
        {/each}
      </div>
    </div>
    <div class="field">{settings.lang === 'de' ? 'Kartenblatt' : 'Card deck'}
      <span class="small muted">Jass &amp; Durak</span>
      <DeckSelect supported={JASS} lang={settings.lang} />
      <span class="small muted">Blackjack, Hold'em, Baccarat, Three Card, Hi-Lo</span>
      <DeckSelect supported={FULL} which="cards52" lang={settings.lang} />
    </div>
    <label class="switch"><span>{settings.lang === 'de' ? 'Kurze Zahlen (10k, 1,25 Mio.)' : 'Short numbers (10k, 1.25M)'}</span><input type="checkbox" bind:checked={settings.short} /></label>
    <label class="switch"><span>{t('settings.bots')}</span><input type="checkbox" bind:checked={settings.bots} /></label>
    <label class="switch"><span>{t('settings.sound')}</span><input type="checkbox" bind:checked={settings.sound} /></label>
    <label class="vol" class:off={!settings.sound}><span>{t('settings.sfxVol')}</span><input type="range" min="0" max="1" step="0.05" bind:value={settings.sfxVol} disabled={!settings.sound} onchange={() => sfx('chip')} /><b class="mono">{Math.round(settings.sfxVol * 100)}</b></label>
    <label class="switch"><span>{t('settings.music')}</span><input type="checkbox" bind:checked={settings.music} /></label>
    <label class="vol" class:off={!settings.music || !settings.sound}><span>{t('settings.musicVol')}</span><input type="range" min="0" max="1" step="0.05" bind:value={settings.musicVol} disabled={!settings.music || !settings.sound} /><b class="mono">{Math.round(settings.musicVol * 100)}</b></label>
  </div>
</dialog>

<dialog bind:this={gate} oncancel={(e) => { e.preventDefault(); if (!ui.welcome) ui.nameAsk?.(false); }}>
  <form class="dlg" onsubmit={confirmName}>
    {#if ui.welcome}
      <p class="eyebrow">Betly</p>
      <h2>{t('gate.title')}</h2>
      <p class="muted">{t('gate.text')}</p>
      <div class="seg">
        <button type="button" class:on={settings.lang === 'de'} onclick={() => (settings.lang = 'de')}>Deutsch</button>
        <button type="button" class:on={settings.lang === 'en'} onclick={() => (settings.lang = 'en')}>English</button>
      </div>
      {@render google(welcomeGoogle)}
      <p class="small muted">{t('acc.welcome')}</p>
      <p class="or small muted"><span>{t('acc.guest')}</span></p>
    {:else}
      <h2>{t('name.title')}</h2>
    {/if}
    <label class="field">{t('settings.name')}
      <span class="fld"><span class="ic" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg></span>
      <!-- svelte-ignore a11y_autofocus -->
      <input bind:value={draft} maxlength="20" autofocus autocomplete="nickname" enterkeyhint="go" oninput={() => (gateErr = '')} /></span>
    </label>
    {#if gateErr}<p class="small accent" role="alert">{gateErr}</p>{/if}
    <button class="btn primary big" disabled={!draft.trim() || nameBusy}>{ui.welcome ? t('gate.ok') : t('name.ok')}</button>
    {#if ui.welcome}
      <p class="small muted links"><a href="#/haftung">{t('legal.disclaimer')}</a> · <a href="#/datenschutz">{t('legal.privacy')}</a></p>
    {:else}
      <button type="button" class="btn sm ghost" onclick={() => ui.nameAsk?.(false)}>{t('name.cancel')}</button>
    {/if}
  </form>
</dialog>

<style>
  .vol { display: grid; grid-template-columns: 1fr minmax(120px, 1.4fr) 30px; align-items: center; gap: 10px; font-size: 0.85rem; color: var(--muted); padding-left: 12px; }
  .vol input { accent-color: var(--accent); width: 100%; }
  .vol b { font-weight: 500; font-size: 0.78rem; text-align: right; }
  .vol.off { opacity: 0.45; }
  .dlg { display: grid; gap: 16px; padding: 24px; }
  header { display: flex; justify-content: space-between; align-items: center; }
  h2 { margin: 0; font-size: 1.6rem; letter-spacing: -0.03em; }
  .bal { display: grid; gap: 6px; }
  .bal strong { font-size: 2.4rem; letter-spacing: -0.03em; }
  .big { min-height: 52px; width: 100%; }
  .small { font-size: 0.82rem; margin: 0; }
  .muted { color: var(--muted); margin: 0; }
  .accent { color: var(--accent); }
  .stats { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin: 0; }
  .stats div { background: var(--bg-2); border-radius: 14px; padding: 10px 12px; }
  dt { font-size: 0.75rem; color: var(--muted); }
  dd { margin: 2px 0 0; font-size: 1.05rem; }
  .seg { display: flex; border: 1px solid var(--line-2); border-radius: 999px; padding: 3px; gap: 3px; }
  .seg button { flex: 1; border: 0; background: none; min-height: 36px; border-radius: 999px; }
  .seg button.on { background: var(--text); color: var(--bg); }
  .themes { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  .thc { display: grid; gap: 4px; align-content: start; }
  .th { width: 100%; display: grid; gap: 8px; justify-items: start; padding: 10px; border-radius: 14px; border: 1px solid var(--line-2); background: var(--bg); color: var(--text); font-size: 0.8rem; }
  .th.lk { opacity: 0.6; cursor: default; }
  .th.lk .sw { display: grid; place-items: center; color: var(--text); }
  .shoplink { font-size: 0.75rem; color: var(--accent); text-align: center; padding: 4px; }
  .th.on { outline: 2px solid var(--accent); outline-offset: 1px; }
  .sw { width: 100%; height: 34px; border-radius: 8px; background: linear-gradient(135deg, var(--bg) 0 50%, var(--felt) 50% 80%, var(--accent) 80%); border: 1px solid var(--line-2); }
  .links a { color: var(--muted); }
  .hbtns { display: flex; gap: 4px; }
  .mw { position: relative; }
  .menu { position: absolute; right: 0; top: calc(100% + 6px); z-index: 10; width: min(290px, calc(100vw - 64px)); display: grid; padding: 6px; border-radius: 16px; background: var(--surface); border: 1px solid var(--line-2); box-shadow: 0 20px 44px -12px rgba(0, 0, 0, 0.65); transform-origin: top right; animation: dd 0.22s var(--ease-snap) both; }
  @keyframes dd { from { opacity: 0; transform: scale(0.96) translateY(-4px); } }
  .mi { text-align: left; background: none; border: 0; color: var(--text); padding: 10px 12px; min-height: 44px; border-radius: 10px; font: inherit; font-size: 0.9rem; overflow-wrap: anywhere; }
  .mi:disabled { opacity: 0.4; }
  @media (hover: hover) { .mi:hover:not(:disabled) { background: var(--bg-2); } }
  .mi.danger { color: var(--accent); }
  .tag { font-size: 1.25rem; letter-spacing: -0.02em; overflow-wrap: anywhere; line-height: 1.15; }
  .google { display: inline-flex; align-items: center; justify-content: center; gap: 10px; width: 100%; min-height: 44px; }
  .danger { color: var(--accent); }
  .who { display: flex; align-items: center; gap: 14px; }
  .id { flex: 1; display: grid; gap: 2px; min-width: 0; }
  .tagb { border: 0; background: none; padding: 4px 0; text-align: left; color: inherit; border-radius: 8px; transition: transform 0.25s var(--spring-snappy); }
  .tagb:active:not(:disabled) { transform: scale(0.98); }
  .share { flex: none; margin-left: 16px; }
  .tabs { margin-top: -6px; }
  .tabs :global(.seg) { margin-top: 0; }
  .flash { font-size: 0.78rem; color: var(--muted); }
  .avb { position: relative; flex: none; padding: 4px; border: 0; background: none; border-radius: 50%; line-height: 0; transition: transform 0.25s var(--spring-snappy); }
  .avb:active { transform: scale(0.95); }
  @media (hover: hover) { .avb:hover { transform: scale(1.04); } }
  .edit { position: absolute; right: 2px; bottom: 2px; width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; background: var(--accent); color: #fff; border: 2px solid var(--bg); }
  .pname { color: var(--text); font-size: 1rem; }
  .nrow { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .nform { display: grid; gap: 10px; animation: dd 0.25s var(--ease-snap) both; }
  .nbtn { display: flex; gap: 8px; flex-wrap: wrap; }
  .nbtn .primary { flex: 1; min-width: 0; white-space: normal; }
  .fld { display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 14px; border: 1px solid var(--line-2); border-radius: 999px; background: var(--bg-2); transition: border-color 0.2s, box-shadow 0.2s; }
  .fld:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 28%, transparent); }
  .fld .ic { display: grid; color: var(--muted); }
  .fld input { flex: 1; min-width: 0; min-height: 40px; padding: 0; border: 0; background: none; outline: 0; }
  .picker { display: grid; gap: 10px; padding: 12px; border-radius: 16px; background: var(--bg-2); animation: pk 0.3s var(--ease-snap) both; }
  @keyframes pk { from { opacity: 0; transform: translateY(-6px); } }
  .prow { display: flex; align-items: center; gap: 10px; }
  .q { flex: 1; min-width: 0; min-height: 40px; padding: 0 14px; border-radius: 999px; border: 1px solid var(--line-2); background: var(--bg); outline: 0; }
  .q:focus { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 28%, transparent); }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(56px, 1fr)); gap: 8px; max-height: 220px; overflow-y: auto; padding: 4px; justify-items: center; }
  .opt { display: inline-flex; align-items: center; gap: 8px; border: 2px solid transparent; background: none; color: var(--text); border-radius: 999px; padding: 3px; line-height: 0; font: inherit; font-size: 0.85rem; transition: transform 0.2s var(--ease-snap); }
  .opt span { line-height: 1.2; padding-right: 8px; }
  .opt.c { border-radius: 50%; }
  .opt.on { border-color: var(--accent); }
  .opt:active { transform: scale(0.94); }
  @media (hover: hover) { .opt:hover { transform: scale(1.06); } }
  @media (prefers-reduced-motion: reduce) { .picker, .avb, .opt, .menu, .nform, .tagb { animation: none; transition: none; } }
  .or { display: flex; align-items: center; gap: 10px; }
  .or::before, .or::after { content: ''; flex: 1; border-top: 1px solid var(--line-2); }
</style>
