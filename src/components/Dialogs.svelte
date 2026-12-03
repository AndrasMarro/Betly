<script lang="ts">
  import { settings, wallet, ui, claimBonus, bonusReadyIn, fmt, BROKE, type Theme } from '../lib/state.svelte';
  import { t } from '../lib/i18n';
  import { sfx } from '../lib/sfx';
  import JassCard from './JassCard.svelte';
  import { decksFor, pickDeck } from '../lib/decks';
  import type { Deck } from '../games/jass';
  import { JASS, FULL } from '../lib/decks';
  import CardIcon from './CardIcon.svelte';
  import { shop, owns, loadShop } from '../lib/shop.svelte';
  import { account, signIn, renameTo, nameInfo, nameError, setInvisible } from '../lib/account.svelte';
  import { say } from '../lib/ranks.svelte';
  import AccountDialog from './AccountDialog.svelte';
  import Avatar from './Avatar.svelte';
  import AvatarPicker from './AvatarPicker.svelte';

  let credits: HTMLDialogElement, prefs: HTMLDialogElement, gate: HTMLDialogElement;
  let draft = $state('');
  let now = $state(Date.now());
  $effect(() => { if (!ui.account) editing = false; });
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

  $effect(() => { if (ui.credits) credits.showModal(); else credits.close(); });
  $effect(() => { if (ui.settings) prefs.showModal(); else prefs.close(); });
  // the welcome screen's Google button: the notice counts as read, then off to Google
  // Cause of the repeated welcome: the settings are saved by an effect (a microtask) that never ran before the redirect, and
  // 'betly:hi' was only set after the name dialog resolved. So both are written synchronously here, plus a flag for the greeting.
  function welcomeGoogle() {
    settings.accepted = true;
    try {
      localStorage.setItem('betly:settings', JSON.stringify(settings));
      sessionStorage.setItem('betly:hi', '1');
      sessionStorage.setItem('betly:google', '1');
    } catch {}
    signIn();
  }
  let hi: HTMLDialogElement, hiOpen = $state(false), pick = $state(false), invMsg = $state('');
  $effect(() => {
    if (hiOpen || !account.user || account.user.guest) return;
    try { if (sessionStorage.getItem('betly:google')) { sessionStorage.removeItem('betly:google'); hiOpen = true; } } catch {}
  });
  $effect(() => { if (hiOpen) hi.showModal(); else if (hi?.open) hi.close(); });
  $effect(() => { if (!ui.settings) { pick = false; invMsg = ''; } });
  async function toggleInv(on: boolean) { invMsg = (await setInvisible(on)) ?? ''; }
  function place(e: Event) {
    const pop = e.currentTarget as HTMLElement;
    if ((e as ToggleEvent).newState !== 'open') return;
    const btn = document.querySelector(`[popovertarget="${pop.id}"]`) as HTMLElement, r = btn.getBoundingClientRect();
    const h = pop.offsetHeight, below = innerHeight - r.bottom - 12 >= h || r.top < h + 12;
    pop.style.width = r.width + 'px';
    pop.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, r.left)) + 'px';
    pop.style.top = Math.max(8, below ? r.bottom + 6 : r.top - h - 6) + 'px';
    (pop.querySelector('.on') as HTMLElement | null)?.focus();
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
    now = Date.now(); // the clock stood still while closed: without this the button showed a countdown for a second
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
  const shown = $derived(themes.filter((th) => !locked(th)));
  function setDeck(which: 'cards' | 'cards52', d: Deck) { if (which === 'cards52') settings.cards52 = d; else settings.cards = d; }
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

<AccountDialog />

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

{#snippet decks(supported: Deck[], which: 'cards' | 'cards52')}
  {@const cur = pickDeck(settings[which], supported)}
  {@const list = decksFor(supported)}
  {@const now = list.find((d) => d.id === cur) ?? list[0]}
  {@const pid = 'dk-' + which}
  <button type="button" class="dsel" popovertarget={pid} aria-haspopup="listbox">
    <span class="dprev"><JassCard icon card={{ s: 0, r: 6 }} deck={now.id === 'classic' ? 'fr' : now.id} /></span>
    <span class="dname">{now[settings.lang === 'en' ? 'en' : 'de']}</span>
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
  </button>
  <div id={pid} class="dpop" popover="auto" role="listbox" aria-label={L('Kartenblatt', 'Card deck')} ontoggle={place}>
    {#each list as d}
      <button type="button" role="option" aria-selected={cur === d.id} class="drow" class:on={cur === d.id} onclick={(e) => { setDeck(which, d.id); (e.currentTarget as HTMLElement).closest<HTMLElement>('[popover]')?.hidePopover(); }}>
        <span class="dprev big"><JassCard icon card={{ s: 0, r: 6 }} deck={d.id === 'classic' ? 'fr' : d.id} /></span>
        <span class="dname">{d[settings.lang === 'en' ? 'en' : 'de']}</span>
        {#if cur === d.id}<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>{/if}
      </button>
    {/each}
  </div>
{/snippet}

<dialog bind:this={prefs} class="prefs" onclose={() => (ui.settings = false)} onclick={(e) => e.target === prefs && (ui.settings = false)}>
  <div class="dlg">
    <header><h2>{t('settings.title')}</h2><button class="btn icon sm ghost" onclick={() => (ui.settings = false)} aria-label={t('close')}>×</button></header>

    {#if pick}
      <div class="view"><AvatarPicker onclose={() => (pick = false)} /></div>
    {:else}
    <div class="view">
    <section class="sec">
      <h3>{L('Spieler', 'Player')}</h3>
      <div class="field">{t('settings.name')}<b class="pname">{settings.name}</b>{@render nameBox()}</div>
      {#if account.user && !account.user.guest}
        <div class="field">{L('Profilbild', 'Profile picture')}
          <div class="nrow">
            <Avatar avatar={account.user.avatarCard} upload={account.user.upload} google={account.user.avatar} name={settings.name} frame={account.user.frame} size={48} />
            <button class="btn sm" onclick={() => (pick = true)}>{L('Ändern', 'Change')}</button>
          </div>
        </div>
        <label class="switch"><span>{L('Unsichtbar (Freunde sehen dich offline)', 'Invisible (friends see you offline)')}</span><input type="checkbox" checked={!!account.user.invisible} onchange={(e) => toggleInv(e.currentTarget.checked)} /></label>
        {#if invMsg}<p class="small accent" role="alert">{invMsg}</p>{/if}
      {/if}
      <div class="field">{t('settings.lang')}
        <div class="seg">
          <button class:on={settings.lang === 'de'} onclick={() => (settings.lang = 'de')}>Deutsch</button>
          <button class:on={settings.lang === 'en'} onclick={() => (settings.lang = 'en')}>English</button>
        </div>
      </div>
    </section>

    <section class="sec">
      <h3>{L('Darstellung', 'Appearance')}</h3>
      <div class="themes">
        {#each shown as th}
          <button class="th" data-theme={th} class:on={settings.theme === th} onclick={() => (settings.theme = th)}>
            <span class="sw"></span>{t(('theme.' + th) as any)}
          </button>
        {/each}
        <a class="th more" href="#/shop" onclick={() => (ui.settings = false)}>
          <span class="sw"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg></span>{L('Mehr im Laden', 'More in the shop')}
        </a>
      </div>
      <label class="switch"><span>{L('Kurze Zahlen (10k, 1,25 Mio.)', 'Short numbers (10k, 1.25M)')}</span><input type="checkbox" bind:checked={settings.short} /></label>
    </section>

    <section class="sec">
      <h3>{L('Kartenblatt', 'Card deck')}</h3>
      <div class="two">
        <div class="field"><span class="small muted">Jass &amp; Durak</span>{@render decks(JASS, 'cards')}</div>
        <div class="field"><span class="small muted">Blackjack, Hold'em, Baccarat, Three Card, Hi-Lo</span>{@render decks(FULL, 'cards52')}</div>
      </div>
    </section>

    <section class="sec">
      <h3>{L('Klang', 'Sound')}</h3>
      <div class="two">
        <div class="col">
          <label class="switch"><span>{t('settings.sound')}</span><input type="checkbox" bind:checked={settings.sound} /></label>
          <label class="vol" class:off={!settings.sound}><span>{t('settings.sfxVol')}</span><input type="range" min="0" max="1" step="0.05" bind:value={settings.sfxVol} disabled={!settings.sound} onchange={() => sfx('chip')} /><b class="mono">{Math.round(settings.sfxVol * 100)}</b></label>
        </div>
        <div class="col">
          <label class="switch"><span>{t('settings.music')}</span><input type="checkbox" bind:checked={settings.music} /></label>
          <label class="vol" class:off={!settings.music || !settings.sound}><span>{t('settings.musicVol')}</span><input type="range" min="0" max="1" step="0.05" bind:value={settings.musicVol} disabled={!settings.music || !settings.sound} /><b class="mono">{Math.round(settings.musicVol * 100)}</b></label>
        </div>
      </div>
    </section>

    <section class="sec">
      <h3>{L('Spiel', 'Game')}</h3>
      <label class="switch"><span>{t('settings.bots')}</span><input type="checkbox" bind:checked={settings.bots} /></label>
    </section>
    </div>
    {/if}
  </div>
</dialog>

<dialog bind:this={hi} onclose={() => (hiOpen = false)}>
  <div class="dlg hi">
    {#if account.user}
      <Avatar avatar={account.user.avatarCard} upload={account.user.upload} google={account.user.avatar} name={settings.name} frame={account.user.frame} size={72} />
    {/if}
    <h2>{L('Mit Google angemeldet', 'Signed in with Google')}</h2>
    <p class="pname">{settings.name}</p>
    <button class="btn primary big" onclick={() => (hiOpen = false)}>{L("Alles klar, los geht's", "Got it, let's play")}</button>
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
  .themes { display: grid; grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); gap: 8px; }
  .th { width: 100%; display: grid; gap: 8px; justify-items: start; padding: 10px; border-radius: 14px; border: 1px solid var(--line-2); background: var(--bg); color: var(--text); font-size: 0.8rem; }
  .th.more { border-style: dashed; text-decoration: none; color: var(--muted); }
  .th.more .sw { display: grid; place-items: center; background: var(--bg-2); color: var(--accent); transition: transform 0.3s var(--spring-snappy, var(--ease-snap)); }
  @media (hover: hover) { .th.more:hover .sw { transform: scale(1.06); } .th.more:hover { color: var(--text); } }
  .prefs { width: min(640px, 94vw); max-width: 94vw; }
  .sec { display: grid; gap: 12px; padding-top: 16px; border-top: 1px solid var(--line-2); }
  .sec h3 { margin: 0; font-size: 0.72rem; letter-spacing: 0.1em; text-transform: uppercase; color: var(--muted); font-weight: 600; }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; align-items: start; }
  .col { display: grid; gap: 12px; }
  .dsel, .drow { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 56px; padding: 6px 12px; border-radius: 14px; border: 1px solid var(--line-2); background: var(--bg); color: var(--text); font-size: 0.9rem; text-align: left; transition: transform 0.25s var(--spring-snappy, var(--ease-snap)); }
  .dsel svg { margin-left: auto; color: var(--muted); }
  .dname { flex: 1; min-width: 0; }
  .dprev { display: grid; width: 32px; flex: none; }
  .dprev.big { width: 48px; }
  .dpop { inset: auto; margin: 0; top: 0; left: 0; display: none; gap: 4px; padding: 6px; max-height: min(70vh, 480px); overflow: auto; border: 1px solid var(--line-2); border-radius: 16px; background: var(--surface); color: var(--text); box-shadow: 0 20px 44px -12px rgba(0, 0, 0, 0.65); }
  .dpop:popover-open { display: grid; animation: dd 0.22s var(--spring-snappy, var(--ease-snap)) both; }
  .drow { min-height: 76px; border-color: transparent; background: var(--bg-2); }
  .drow.on { outline: 2px solid var(--accent); outline-offset: -2px; }
  .drow svg { color: var(--accent); }
  .dsel:focus-visible, .drow:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  @media (hover: hover) { .dsel:hover, .drow:hover { transform: translateY(-1px); } }
  .view { display: grid; gap: 16px; animation: vin 0.28s var(--spring-snappy, var(--ease-snap)) both; }
  @keyframes vin { from { opacity: 0; transform: translateY(6px); } }
  .hi { justify-items: center; text-align: center; min-width: min(320px, 80vw); }
  @media (max-width: 560px) { .two { grid-template-columns: 1fr; } .dlg { padding: 18px; } }
  @media (prefers-reduced-motion: reduce) { .dsel, .drow, .th.more .sw { transition: none; } .dpop:popover-open, .view { animation: none; } }
  .th.on { outline: 2px solid var(--accent); outline-offset: 1px; }
  .sw { width: 100%; height: 34px; border-radius: 8px; background: linear-gradient(135deg, var(--bg) 0 50%, var(--felt) 50% 80%, var(--accent) 80%); border: 1px solid var(--line-2); }
  .links a { color: var(--muted); }
  @keyframes dd { from { opacity: 0; transform: scale(0.96) translateY(-4px); } }
  .google { display: inline-flex; align-items: center; justify-content: center; gap: 10px; width: 100%; min-height: 44px; }
  .pname { color: var(--text); font-size: 1rem; }
  .nrow { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .nform { display: grid; gap: 10px; animation: dd 0.25s var(--ease-snap) both; }
  .nbtn { display: flex; gap: 8px; flex-wrap: wrap; }
  .nbtn .primary { flex: 1; min-width: 0; white-space: normal; }
  .fld { display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 14px; border: 1px solid var(--line-2); border-radius: 999px; background: var(--bg-2); transition: border-color 0.2s, box-shadow 0.2s; }
  .fld:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 28%, transparent); }
  .fld .ic { display: grid; color: var(--muted); }
  .fld input { flex: 1; min-width: 0; min-height: 40px; padding: 0; border: 0; background: none; outline: 0; }
  @media (prefers-reduced-motion: reduce) { .nform { animation: none; } }
  .or { display: flex; align-items: center; gap: 10px; }
  .or::before, .or::after { content: ''; flex: 1; border-top: 1px solid var(--line-2); }
</style>
