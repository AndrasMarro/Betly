<script lang="ts">
  import Avatar from './components/Avatar.svelte';
  import { fade } from 'svelte/transition';
  import Dialogs from './components/Dialogs.svelte';
  import Search from './components/Search.svelte';
  import { settings, wallet, ui, fmt, bonusReadyIn, claimBonus, askName, risk } from './lib/state.svelte';
  import { t } from './lib/i18n';
  import { byId } from './lib/games';
  import { visit } from './lib/mine.svelte';
  import { VERSION } from './lib/version';
  import { menuMusic, setVolumes, sfx } from './lib/sfx';
  import { note } from './lib/ranks.svelte';
  import { account, hasSession, bootPic } from './lib/account.svelte';
  // höchster Jeton-Stil, den das Guthaben erreicht (über 5000 gibt es keinen höheren Stil)
  const chipV = $derived([5000, 1000, 500, 100, 25, 5].find((v) => wallet.balance >= v) ?? 1);

  let hash = $state(location.hash);
  visit(location.hash.slice(2).split(/[?/]/)[0]);
  const path = $derived(hash.slice(1).split('?')[0] || '/');
  const [section, arg] = $derived(path.split('/').filter(Boolean));

  const pages: Record<string, () => Promise<{ default: any }>> = {
    roulette: () => import('./pages/Roulette.svelte'),
    blackjack: () => import('./pages/Blackjack.svelte'),
    slots: () => import('./pages/Slots.svelte'),
    rocket: () => import('./pages/Rocket.svelte'),
    balloon: () => import('./pages/Balloon.svelte'),
    mines: () => import('./pages/Mines.svelte'),
    dice: () => import('./pages/Dice.svelte'),
    hop: () => import('./pages/Hop.svelte'),
    tower: () => import('./pages/Tower.svelte'),
    coinflip: () => import('./pages/CoinFlip.svelte'),
    hilo: () => import('./pages/HiLo.svelte'),
    plinko: () => import('./pages/Plinko.svelte'),
    wheel: () => import('./pages/LuckWheel.svelte'),
    scratch: () => import('./pages/Scratch.svelte'),
    cases: () => import('./pages/Cases.svelte'),
    snake: () => import('./pages/Snake.svelte'),
    crossy: () => import('./pages/Crossy.svelte'),
    minesweeper: () => import('./pages/Minesweeper.svelte'),
    baccarat: () => import('./pages/Baccarat.svelte'),
    threecard: () => import('./pages/ThreeCard.svelte'),
    jass: () => import('./pages/Jass.svelte'),
    derby: () => import('./pages/Derby.svelte'),
    durak: () => import('./pages/Durak.svelte'),
    holdem: () => import('./pages/Poker.svelte'),
    keno: () => import('./pages/Keno.svelte'),
    lotto: () => import('./pages/Lotto.svelte'),
    cups: () => import('./pages/Cups.svelte'),
    g2048: () => import('./pages/Game2048.svelte'),
    tetris: () => import('./pages/Tetris.svelte'),
    words: () => import('./pages/Words.svelte'),
    memory: () => import('./pages/Memory.svelte'),
    ships: () => import('./pages/Ships.svelte'),
    slf: () => import('./pages/Slf.svelte'),
    doodle: () => import('./pages/Doodle.svelte'),
    tanks: () => import('./pages/Tanks.svelte'),
    classic: () => import('./pages/Lobby.svelte'),
    arcade: () => import('./pages/Lobby.svelte'),
    ranks: () => import('./pages/Ranks.svelte'),
    admin: () => import('./pages/Admin.svelte'),
    'cards-preview': () => import('./pages/CardsPreview.svelte'),
    friend: () => import('./pages/FriendLink.svelte'),
    soon: () => import('./pages/Soon.svelte'),
    impressum: () => import('./pages/Legal.svelte'),
    datenschutz: () => import('./pages/Legal.svelte'),
    haftung: () => import('./pages/Legal.svelte'),
  };
  import Home from './pages/Home.svelte';
  import Cards, { CARD_ROUTES } from './pages/Cards.svelte';
  const isCards = (s?: string) => !!s && CARD_ROUTES.includes(s);

  let forfeit = $state(false);
  let capMsg = $state('');
  $effect(() => {
    const c = ui.capped;
    if (!c) return;
    capMsg = t('skill.capped').replace('{amt}', fmt(c.amt));
    const id = setTimeout(() => (capMsg = ''), 4000);
    return () => clearTimeout(id);
  });

  function onhash() {
    // in-page anchors (#games) are not routes
    if (location.hash && !location.hash.startsWith('#/')) {
      document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' });
      history.replaceState(null, '', '#/');
      return;
    }
    const prev = hash.split('?')[0];
    hash = location.hash;
    if (prev === hash.split('?')[0]) return; // same page, only the query changed
    if (risk.amt > 0) {
      risk.amt = 0;
      forfeit = true;
      setTimeout(() => (forfeit = false), 3000);
    }
    if (!(isCards(prev.slice(1)) && isCards(section))) scrollTo(0, 0);
    visit(hash.slice(2).split(/[?/]/)[0]);
  }

  let now = $state(Date.now());
  $effect(() => {
    const id = setInterval(() => (now = Date.now()), 5000);
    return () => clearInterval(id);
  });
  const bonusReady = $derived(bonusReadyIn(now) === 0);
  // the blinking + claims the bonus right away; anywhere else on the chip opens the credits dialog
  function balanceClick(e: MouseEvent) {
    if ((e.target as Element).closest('.plus') && bonusReadyIn(Date.now()) === 0) {
      if (claimBonus()) { sfx('win'); now = Date.now(); }
      return;
    }
    ui.credits = true;
  }
  const links = [['classic', 'cat.classic'], ['arcade', 'cat.arcade']] as const;
  const activeCat = $derived(section === 'soon' ? byId(arg)?.cat : (byId(section)?.cat ?? section));

  // ask for a name once per browser session (also shows the play-money notice)
  try {
    // signed-in players skip it: they already accepted the notice and have a name
    if (!sessionStorage.getItem('betly:hi') && !hasSession()) askName(true).then(() => sessionStorage.setItem('betly:hi', '1'));
  } catch {
    askName(true);
  }

  // lounge music only in the menus
  const inMenu = $derived(!section || section === 'classic' || section === 'arcade');
  $effect(() => menuMusic(inMenu && settings.music && settings.sound));
  $effect(() => setVolumes(settings.sfxVol, settings.musicVol));
</script>

<svelte:window onhashchange={onhash} onbeforeunload={(e) => { if (risk.amt > 0) e.preventDefault(); }} />

{#if forfeit}<div class="toast" role="status" aria-live="polite" transition:fade>{t('round.forfeit')}</div>{/if}
{#if note.msg}<div class="toast" role="status" aria-live="polite" transition:fade>{note.msg}</div>{/if}
{#if capMsg}<div class="toast" role="status" aria-live="polite" transition:fade>{capMsg}</div>{/if}

<nav class="nav" class:rich={wallet.balance >= 1_000_000}>
  <div class="wrap row">
    <a class="logo" href="#/" aria-label="Betly">
      <span class="mark" aria-hidden="true"></span>Betly
    </a>
    <div class="links">
      {#each links as [id, key]}
        <a href="#/{id}" class:on={activeCat === id}>{t(key)}</a>
      {/each}
      <a href="#/packs" class:on={isCards(section)}>{settings.lang === 'de' ? 'Tresor' : 'Vault'}<span class="beta">Beta</span></a>
    </div>
    <div class="tools">
      <button class="balance" onclick={balanceClick} aria-label={t('nav.credits')} title={fmt(wallet.balance, true)}>
        {#key chipV}<span class="chip snap" data-v={chipV} style="--size:22px"></span>{/key}
        <span class="mono">{fmt(wallet.balance)}</span>
        <span class="plus" class:ready={bonusReady}>+</span>
      </button>
      <button class="btn icon ghost find" onclick={() => (ui.search = true)} aria-label={t('search.title')} title={t('search.title') + ' ( / )'}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="11" cy="11" r="7" /><path d="M16.5 16.5L21 21" /></svg>
      </button>
      <button class="btn icon ghost music" class:off={!settings.music || !settings.sound} onclick={() => (settings.music = !(settings.music && settings.sound)) && (settings.sound = true)} aria-label={t('settings.music')} aria-pressed={settings.music && settings.sound}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M9 18V5l11-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="17" cy="16" r="3" /></svg>
      </button>
      <button class="btn icon ghost acct" class:pic={(account.user && !account.user.guest) || (!account.user && !!bootPic)} onclick={() => (ui.account = true)} aria-label={t('acc.title')} title={ui.signedIn ? account.user?.email : t('acc.google')}>
        {#if account.user && !account.user.guest}
          <Avatar avatar={account.user.avatarCard} upload={account.user.upload} google={account.user.picReady ? account.user.avatar : null} name={settings.name || account.user.name || '?'} size={36} />
        {:else if !account.user && bootPic}
          <Avatar avatar={bootPic.card} upload={bootPic.upload} google={bootPic.g} name={settings.name || '?'} size={36} />
        {:else}
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>
        {/if}
      </button>
      <button class="btn icon ghost gear" onclick={() => (ui.settings = true)} aria-label={t('nav.settings')}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
      </button>
    </div>
  </div>
</nav>

<main>
  {#key isCards(section) ? 'cards' : path}
    <div in:fade={{ duration: 220 }}>
      {#if !section}
        <Home />
      {:else if isCards(section)}
        <Cards id={arg} page={section} />
      {:else if pages[section]}
        {#await pages[section]() then m}
          <m.default id={arg} page={section} />
        {/await}
      {:else}
        <Home />
      {/if}
    </div>
  {/key}
</main>

<footer class="foot">
  <div class="wrap">
    <div class="top">
      <a class="logo" href="#/"><span class="mark" aria-hidden="true"></span>Betly</a>
      <nav aria-label="Legal">
        <a href="#/impressum">{t('legal.imprint')}</a>
        <a href="#/datenschutz">{t('legal.privacy')}</a>
        <a href="#/haftung">{t('legal.disclaimer')}</a>
      </nav>
    </div>
    <p>{t('footer.note')}</p>
    <p class="ver mono">Version {VERSION} - Andras Marro</p>
    <details class="help">
      <summary>{t('footer.helpTitle')}</summary>
      <p class="muted">{t('footer.helpText')}</p>
      <ul>
        <li><a href="https://www.sos-spielsucht.ch" target="_blank" rel="noopener noreferrer">sos-spielsucht.ch</a> · <a href="tel:0800040080">0800 040 080</a> (CH, {t('footer.free')})</li>
        <li><a href="https://www.check-dein-spiel.de" target="_blank" rel="noopener noreferrer">check-dein-spiel.de</a> (DE)</li>
      </ul>
    </details>
  </div>
</footer>

<Dialogs />
<Search />

<style>
  :global(:root) { --nav-h: 68px; }
  .nav {
    position: sticky; top: 0; z-index: 50; height: var(--nav-h); display: flex; align-items: center;
    background: color-mix(in srgb, var(--bg) 72%, transparent); backdrop-filter: blur(14px); border-bottom: 1px solid var(--line);
  }
  .row { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 16px; }
  .row .logo { justify-self: start; }
  .row .tools { justify-self: end; }
  .logo { display: inline-flex; align-items: center; gap: 10px; text-decoration: none; font-weight: 700; font-size: 1.2rem; letter-spacing: -0.04em; }
  .mark { width: 22px; height: 22px; border-radius: 50%; background: var(--accent); box-shadow: inset 0 0 0 5px var(--accent), inset 0 0 0 7px var(--bg); }
  .links { display: flex; gap: 4px; padding: 4px; border-radius: 999px; border: 1px solid var(--line); }
  .links a { text-decoration: none; font-size: 0.85rem; padding: 7px 14px; border-radius: 999px; color: var(--muted); transition: color 0.2s, background 0.2s; }
  .links a:hover { color: var(--text); }
  .beta { margin-left: 6px; padding: 1px 6px; border-radius: 999px; border: 1px solid var(--line-2); font-size: .62rem; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); vertical-align: 1px; }
  .links a.on { background: var(--surface-2); color: var(--text); }
  .tools { display: flex; gap: 6px; align-items: center; }
  .music.off { opacity: 0.4; }
  .acct { overflow: hidden; padding: 0; }
  /* own picture: the photo is the button, no second ring around it */
  .acct.pic { border-color: transparent; background: none; }
  .acct.pic :global(.av) { box-shadow: 0 0 0 1px var(--line-2); transition: box-shadow .2s var(--ease-snap); }
  @media (hover: hover) { .acct.pic:hover :global(.av) { box-shadow: 0 0 0 2px var(--accent); } }
  .music.off svg { stroke-dasharray: 2 2; }
  .balance {
    display: inline-flex; align-items: center; gap: 10px; min-height: 44px; padding: 0 6px 0 10px; border-radius: 999px; border: 1px solid var(--line-2);
    background: var(--surface); font-size: 0.9rem; font-weight: 600;
  }
  .balance { position: relative; }
  .snap { animation: chip-snap 0.5s var(--spring-snappy) backwards; }
  @keyframes chip-snap { from { transform: scale(0.6); opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .snap { animation: none; } }
  .toast { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); z-index: 100; max-width: calc(100vw - 32px); padding: 10px 16px; border-radius: 999px; background: var(--surface-2); border: 1px solid var(--line-2); font-size: 0.9rem; text-align: center; pointer-events: none; }
  .plus { width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; background: var(--surface-2); font-size: 1.1rem; position: relative; }
  .plus.ready { background: var(--accent); color: var(--accent-ink); }
  .plus.ready::after { content: ''; position: absolute; inset: -3px; border-radius: 50%; border: 2px solid var(--accent); animation: ring 1.6s ease-out infinite; }
  @keyframes ring { to { transform: scale(1.5); opacity: 0; } }
  main { min-height: 70dvh; }
  .foot { border-top: 1px solid var(--line); padding: 40px 0 48px; font-size: 0.85rem; }
  .foot .top { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 16px; margin-bottom: 18px; }
  .foot nav { display: flex; gap: 18px; flex-wrap: wrap; }
  .foot nav a { color: var(--muted); text-decoration: none; }
  .foot nav a:hover { color: var(--text); }
  .foot p { margin: 4px 0; }
  /* only for those who look closely */
  .foot .ver { margin-top: 14px; font-size: 0.68rem; letter-spacing: 0.06em; color: var(--muted); opacity: 0.35; transition: opacity 0.4s var(--ease-snap); }
  .foot .ver:hover { opacity: 0.8; }
  .muted { color: var(--muted); }
  .help { margin-top: 6px; color: var(--muted); }
  .help summary { cursor: pointer; width: fit-content; list-style: none; display: inline-flex; align-items: center; gap: 6px; }
  .help summary::-webkit-details-marker { display: none; }
  .help summary::after { content: '›'; transition: transform 0.2s; }
  .help[open] summary::after { transform: rotate(90deg); }
  .help ul { margin: 6px 0 0; padding-left: 18px; display: grid; gap: 4px; }
  .help a { color: var(--text); }

  @media (max-width: 760px) {
    :global(:root) { --nav-h: 112px; }
    .row { grid-template-columns: 1fr auto; gap: 8px; }
    .links { order: 3; grid-column: 1 / -1; justify-content: space-between; }
    .links a { flex: 1; text-align: center; padding: 7px 6px; }
    .nav { height: auto; min-height: var(--nav-h); padding: 10px 0; }
  }
  /* small phones: the music toggle also lives in the settings, so it makes room for the account button */
  @media (max-width: 420px) {
    .tools .music { display: none; }
    .tools { gap: 4px; }
    .balance { gap: 8px; padding-left: 12px; }
    .balance :global(.chip) { display: none; }
    .rich .row .logo { font-size: 0; gap: 0; } /* Millionen brauchen den Platz */
  }
</style>
