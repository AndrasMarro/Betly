<script lang="ts">
  // Account dialog: profile (picture, name, showcase) and friends. Opens with ui.account.
  import { settings, wallet, ui, fmt } from '../lib/state.svelte';
  import { t } from '../lib/i18n';
  import { account, signIn, signOut, deleteAccount, exportData, saveShowcase, renameTo, nameInfo, nameError } from '../lib/account.svelte';
  import { myFriendCode, friendList, loadFriends } from '../lib/ranks.svelte';
  import Avatar from './Avatar.svelte';
  import ShowcaseView from './ShowcaseView.svelte';
  import Friends from './Friends.svelte';
  import PopMenu from './PopMenu.svelte';

  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);

  let acct: HTMLDialogElement;
  let showMail = $state(false), myCode = $state(''), tab = $state<'profile' | 'friends'>('profile');
  let flash = $state(''), ft: ReturnType<typeof setTimeout>;
  const say = (m: string) => { flash = m; clearTimeout(ft); ft = setTimeout(() => (flash = ''), 2200); };
  const friendsN = $derived(friendList.list?.filter((f) => f.state === 'friend').length ?? 0);
  const reqN = $derived(friendList.list?.filter((f) => f.state === 'incoming').length ?? 0);

  $effect(() => { if (ui.account) acct.showModal(); else acct.close(); });
  $effect(() => { if (!ui.account) { showMail = false; tab = 'profile'; editing = false; } });
  $effect(() => { if (ui.account && account.user && !account.user.guest) { myFriendCode().then((c) => (myCode = c ?? '')); loadFriends(); } });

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
</script>

<dialog class="ad" bind:this={acct} onclose={() => (ui.account = false)} onclick={(e) => e.target === acct && (ui.account = false)}>
  <div class="dlg">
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
        <Avatar avatar={account.user.avatarCard} upload={account.user.upload} google={account.user.picReady ? account.user.avatar : null} name={settings.name} frame={account.user.frame} size={72} />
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
      <div class="tabs" role="tablist" data-tab={tab}>
        <i class="ind" aria-hidden="true"></i>
        <button role="tab" aria-selected={tab === 'profile'} onclick={() => (tab = 'profile')}>{L('Profil', 'Profile')}</button>
        <button role="tab" aria-selected={tab === 'friends'} onclick={() => (tab = 'friends')}>{L('Freunde', 'Friends')} <small>{reqN ? `${friendsN} · +${reqN}` : friendsN}</small></button>
      </div>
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
            <ShowcaseView cards={scIds} weapons={swIds} />
          {:else}<p class="small muted">{L('Noch nichts im Showcase.', 'Nothing in your showcase yet.')}</p>{/if}
          <button class="lnk" onclick={toShowroom}>{L('Im Showroom bearbeiten', 'Edit in the showroom')} →</button>
        </section>
        <button class="lnk" onclick={() => { ui.settings = true; ui.account = false; }}>{L('Profilbild in den Einstellungen ändern', 'Change profile picture in settings')} →</button>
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
  </div>
</dialog>

<style>
  dialog.ad { width: min(560px, 94vw); max-height: min(92dvh, 900px); }
  .dlg { padding: 28px; min-height: 520px; }
  .view { display: grid; gap: 18px; align-content: start; }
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
  .tabs { position: relative; display: grid; grid-template-columns: 1fr 1fr; padding: 3px; border-radius: 14px; border: 1px solid var(--line); background: var(--bg-2); }
  .tabs .ind { position: absolute; left: 3px; top: 3px; bottom: 3px; width: calc(50% - 3px); border-radius: 11px; background: var(--surface-2); box-shadow: 0 0 0 1px var(--line-2) inset; transition: transform .45s var(--spring-snappy); pointer-events: none; }
  .tabs[data-tab='friends'] .ind { transform: translateX(100%); }
  .tabs button { position: relative; z-index: 1; border: 0; background: transparent; color: var(--muted); font: inherit; font-size: .88rem; font-weight: 600; min-height: 40px; border-radius: 11px; cursor: pointer; transition: color .2s var(--ease-snap); }
  .tabs button[aria-selected='true'] { color: var(--text); }
  .tabs small { opacity: .7; font-size: .74rem; }
  .sec { display: grid; gap: 12px; padding: 16px; border-radius: 18px; background: var(--bg-2); }
  .nrow { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  .nform { display: grid; gap: 10px; animation: tip 0.25s var(--ease-snap) both; }
  .nbtn { display: flex; gap: 8px; flex-wrap: wrap; }
  .nbtn .primary { flex: 1; min-width: 0; white-space: normal; }
  .fld { display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 0 12px; border: 1px solid var(--line-2); border-radius: 999px; background: var(--bg); transition: border-color 0.2s, box-shadow 0.2s; }
  .fld:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 28%, transparent); }
  .fld .ic { display: grid; color: var(--muted); }
  .fld input { flex: 1; min-width: 0; min-height: 40px; padding: 0; border: 0; background: none; outline: 0; }
  .lnk { justify-self: start; border: 0; background: none; padding: 8px 0; min-height: 44px; color: var(--accent); font: inherit; font-size: .88rem; font-weight: 600; cursor: pointer; }
  @media (hover: hover) { .lnk:hover { text-decoration: underline; } }
  @media (max-width: 560px) { .dlg { padding: 20px 16px; min-height: 0; } .view { gap: 14px; } .sec { padding: 12px; } .tag { font-size: 1.15rem; } }
  @media (prefers-reduced-motion: reduce) { .nform, .tagb, .flash { animation: none; transition: none; } .tabs .ind { transition: none; } }
</style>
