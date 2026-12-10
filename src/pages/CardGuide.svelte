<script lang="ts">
  // «So funktionieren Karten»: seven chapters, each with a short silent looping clip made of the real card components.
  import BetlyCard from '../components/BetlyCard.svelte';
  import BoosterPack from '../components/BoosterPack.svelte';
  import RarityMark from '../components/RarityMark.svelte';
  import CardIcon, { type IconName } from '../components/CardIcon.svelte';
  import { CARD_SET_1 } from '../lib/cardSet1';
  import { toCard, DUST, PITY_AT, PACKS } from '../lib/cards.svelte';
  import { tick } from 'svelte';
  import { settings } from '../lib/state.svelte';
  import { BUDGET } from '../components/duel/rules';

  let { id }: { id?: string; page?: string } = $props(); // id = chapter to open, from #/cards-guide/<id>
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  const fmt = (n: number) => n.toLocaleString(settings.lang === 'de' ? 'de-CH' : 'en-US').replace(/[’']/g, ' ');

  const by = (r: string) => CARD_SET_1.filter((c) => c.rarity === r).map(toCard);
  const K = $derived({ c: by('common'), u: by('uncommon'), h: by('holo'), x: by('ultra'), g: by('gold') });
  const at = <T,>(a: T[], i: number): T => a[i % a.length];

  const chapters: { id: string; icon: IconName; h: [string, string]; p: [string, string]; href: string; link: [string, string] }[] = [
    { id: 'packs', icon: 'pack', h: ['Packs öffnen', 'Opening packs'], href: '#/packs', link: ['Zu den Packs', 'Go to packs'],
      p: [`Ein Pack kostet ${fmt(PACKS[0].price)} Credits (Basis) oder ${fmt(PACKS[1].price)} (Sammler) und enthält 5 Karten. Platz 5 ist der Trefferplatz mit den besten Chancen. Mitleid: Spätestens nach ${PITY_AT} Packs ohne Full-Art oder besser kommt eine.`,
          `A pack costs ${fmt(PACKS[0].price)} credits (Basic) or ${fmt(PACKS[1].price)} (Collector) and holds 5 cards. Slot 5 is the hit slot with the best odds. Pity: after at most ${PITY_AT} packs without a Full-Art or better, you get one.`] },
    { id: 'album', icon: 'album', h: ['Album & Splitter', 'Album & shards'], href: '#/album', link: ['Zum Album', 'Go to album'],
      p: [`Neue Karten landen im Album. Doppelte zerlegst du in Splitter (◈): ${DUST.common[0]} / ${DUST.uncommon[0]} / ${DUST.holo[0]} / ${DUST.ultra[0]} / ${fmt(DUST.gold[0])} je nach Seltenheit. Damit stellst du eine fehlende Karte her; das kostet das 8-Fache.`,
          `New cards land in your album. Duplicates break down into shards (◈): ${DUST.common[0]} / ${DUST.uncommon[0]} / ${DUST.holo[0]} / ${DUST.ultra[0]} / ${fmt(DUST.gold[0])} by rarity. Spend them to craft a missing card; crafting costs 8 times that.`] },
    { id: 'quests', icon: 'quest', h: ['Tagesaufgaben', 'Daily quests'], href: '#/packs', link: ['Zu den Packs', 'Go to packs'],
      p: ['Jeden Tag warten 3 Aufgaben. Ist der Balken voll, holst du die Belohnung ab: 500 bis 2 500 Credits. Hast du alle 3 abgeholt, wartet ein Bonus: 1 Energie und 1 Tauschmarke landen in deiner Vorratsleiste (ist sie voll, gibt es je 2 500 Credits). Neue Aufgaben gibt es um Mitternacht (Zürich).',
          'Every day brings 3 quests. When the bar is full, claim the reward: 500 to 2,500 credits. Once all 3 are claimed, a bonus waits: 1 energy and 1 trade token land in your supply bar (if it is full, you get 2,500 credits for each). New quests arrive at midnight (Zurich time).'] },
    { id: 'lucky', icon: 'lucky', h: ['Wonder Pick', 'Wonder Pick'], href: '#/lucky', link: ['Zum Wonder Pick', 'Go to Wonder Pick'],
      p: ['Jeden Tag gibt es 5 Angebote zu je 5 Karten, in jedem 1 bis 2 gute (Holo oder besser), der Rest normal. Dazu kommt ein sechstes: das Angebot vom letzten Wonder Pick eines Freundes, sonst eines anderen Spielers. Die Karten liegen offen, dann mischen sie sich verdeckt und du tippst eine an. Ein Griff kostet 1 Energie, mit Full-Art 2, mit Gold 4. Die Wahl ist nur Show: Der Server zieht zufällig. Gegriffene Angebote bleiben bis Mitternacht sichtbar. Du bekommst +1 Energie pro Tag (höchstens 4), dazu Energie aus dem Aufgaben-Bonus. Du findest Wonder Pick im Basar.',
          'Every day brings 5 offers of 5 cards, each with 1 to 2 good ones (holo or better). A sixth comes on top: the offer from the latest Wonder Pick of a friend, otherwise of another player. The cards lie face up, then shuffle face down and you tap one. A pick costs 1 energy, 2 with a Full-Art, 4 with gold. Your choice is just show: the server draws at random. Picked offers stay visible until midnight. You get +1 energy per day (4 at most), plus energy from the quest bonus. You find Wonder Pick in the Bazaar.'] },
    { id: 'market', icon: 'market', h: ['Schwarzmarkt', 'Black market'], href: '#/market', link: ['Zum Schwarzmarkt', 'Go to black market'],
      p: ['Täglich 5 Waren, für alle gleich, jede nur 1× pro Tag; an jedem 3. Tag ist Gold dabei. Kaufen geht mit Credits oder Splittern. Im Tauschhandel werden 3 Holo-Dubletten zu 1 Full-Art. Der Countdown zeigt, wann alles neu ist.',
          '5 wares per day, the same for everyone, each only once a day; every 3rd day includes gold. Pay with credits or shards. In barter, 3 Holo duplicates become 1 Full-Art. The countdown shows when everything refreshes.'] },
    { id: 'trades', icon: 'trade', h: ['Tauschen', 'Trading'], href: '#/trades', link: ['Zu den Tauschangeboten', 'Go to trades'],
      p: ['Tauschen startet am 3. Dezember um 16:00. Getauscht wird nur mit Freunden und mit Google-Konto; Konten, die nach dem Start entstehen, dürfen nach 7 Tagen. Je Seite höchstens 5 Karten-Arten und 10 Karten; ein Angebot läuft nach 3 Tagen ab. Jeder Tausch kostet beide 1 Tauschmarke (+1 pro Tag, höchstens 3).',
          'Trading opens on 3 December at 16:00. Trades are friends only and need a Google account; accounts created after the start can trade after 7 days. Each side offers at most 5 kinds and 10 cards; an offer expires after 3 days. Every trade costs both of you 1 trade token (+1 per day, 3 at most).'] },
    { id: 'duel', icon: 'duel', h: ['Duell', 'Duel'], href: '#/duel', link: ['Zum Duell', 'Go to duel'],
      p: [`Dein Deck hat 6 Karten und höchstens ${BUDGET} Kosten: Common 1, Uncommon 2, Holo 3, Full-Art 4, Gold und Exklusiv 5. Es gibt 6 Runden. Wer angreift, wählt Karte und Wert, die höhere Zahl gewinnt; du greifst in den ungeraden Runden an. Die Doppel-Marke gibt es einmal pro Duell, nur in Runde 4 oder 5 und nur als Angreifer: Die Runde zählt 2 Punkte. Steht es nach Punkten gleich, gewinnt der grössere Vorsprung, also die Summe der Wertunterschiede deiner gewonnenen Runden (gedoppelte zählen doppelt). Sind auch die gleich, gilt es als Niederlage. Pause: Nach jedem Kampagnen-Duell ruht das Deck 15 Minuten, das Leihdeck nie. Plätze: 2 Decks sind offen, Platz 3 kommt mit dem Sieg in Stufe 4, Platz 4 mit Stufe 8, Platz 5 kostet ${fmt(25000)} Credits. Turnier: täglich ein Bot-Turnier mit 8 Teilnehmern, Startgeld ${fmt(1000)}, Sieger ${fmt(5000)}.`,
          `Your deck has 6 cards and at most ${BUDGET} cost: common 1, uncommon 2, holo 3, full-art 4, gold and exclusive 5. There are 6 rounds. The attacker picks a card and a value, the higher number wins; you attack in odd rounds. The double mark exists once per duel, only in round 4 or 5 and only for the attacker: the round counts 2 points. If points are level, the bigger lead wins: the sum of the value gaps of your won rounds (doubled ones count twice). If that is level too, it counts as a loss. Rest: after every campaign duel the deck rests 15 minutes, the loan deck never. Slots: 2 decks are open, slot 3 comes with beating stage 4, slot 4 with stage 8, slot 5 costs ${fmt(25000)} credits. Tournament: one bot tournament a day with 8 entrants, entry ${fmt(1000)}, winner ${fmt(5000)}.`] },
  ];

  const RARITY: { k: string; n: string; d: number }[] = [
    { k: 'common', n: 'Common', d: DUST.common[0] }, { k: 'uncommon', n: 'Uncommon', d: DUST.uncommon[0] }, { k: 'holo', n: 'Holo-Rare', d: DUST.holo[0] },
    { k: 'ultra', n: 'Full-Art', d: DUST.ultra[0] }, { k: 'gold', n: 'Gold / Secret', d: DUST.gold[0] },
  ];

  let sw = $state(560); // stage width; scenes are drawn for 560px and scaled to fill ~70%
  let cur = $state(0);
  let paused = $state(false);
  let vis = $state(true);
  const run = $derived(vis && !paused);
  const watch = (el: HTMLElement) => {
    const io = new IntersectionObserver(([e]) => (vis = e.isIntersecting), { threshold: 0.2 });
    io.observe(el);
    return { destroy: () => io.disconnect() };
  };
  const pick = (i: number) => { cur = i; paused = false; };
  const idx = [0, 1, 2, 3, 4];
  // open + scroll to the chapter named by the route id, flash it briefly
  let flash = $state(false);
  let panelEl: HTMLElement | undefined;
  $effect(() => {
    const i = chapters.findIndex((c) => c.id === id);
    if (i < 0) return;
    cur = i; paused = false;
    let t: ReturnType<typeof setTimeout>;
    tick().then(() => {
      panelEl?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      flash = false; requestAnimationFrame(() => (flash = true));
      t = setTimeout(() => (flash = false), 1600);
    });
    return () => clearTimeout(t);
  });
</script>

<div class="guide">
  <nav class="list cpanel" aria-label={L('Kapitel', 'Chapters')}>
    {#each chapters as c, i}
      <button type="button" class:on={cur === i} aria-current={cur === i ? 'true' : undefined} onclick={() => pick(i)}>
        <span class="num">{i + 1}</span><CardIcon name={c.icon} size={18} /><span class="t">{L(...c.h)}</span>
      </button>
    {/each}
  </nav>

  <section class="panel cpanel" class:flash id="guide-{chapters[cur].id}" bind:this={panelEl}>
    <div class="clip" class:run use:watch bind:clientWidth={sw} style="--z:{sw / 560}">
      {#key cur}
        {#if cur === 0}
          <div class="scn" style="--k:1.6">
            <div class="abs pk"><BoosterPack variant="basis" width={96} /></div>
            {#each [K.c[0], K.c[1], K.c[2], K.u[0], K.x[0]] as card, i}
              <div class="abs fc" style="--x:{(i - 2) * 44}px;--r:{(i - 2) * 7}deg;--i:{i};z-index:{i}">
                {#if i === 4}
                  <span class="glow"></span>
                  <div class="flip">
                    <div class="face bk"><BetlyCard card={card} back width={58} strength={0} /></div>
                    <div class="face"><BetlyCard {card} width={58} strength={0} /></div>
                  </div>
                {:else}<BetlyCard {card} width={58} strength={0} />{/if}
              </div>
            {/each}
          </div>
        {:else if cur === 1}
          <div class="scn" style="--k:1.55">
            <div class="abs albw">
              <div class="dup"><BetlyCard card={K.c[0]} width={46} strength={0} /><b class="x2">×2</b></div>
              <div class="alb">
                {#each [K.c[0], K.c[1], K.c[2], K.c[3], K.u[0], K.h[0]] as card}
                  <div class="slot"><BetlyCard {card} width={46} strength={0} /></div>
                {/each}
                <div class="slot"><div class="drop"><BetlyCard card={K.u[1]} width={46} strength={0} /></div></div>
                <div class="slot gap">
                  <div class="craft"><BetlyCard card={K.h[1]} width={46} strength={0} /></div>
                  {#each [-22, -9, 0, 11, 24] as sx, i}<i class="shard" style="--sx:{sx}px;font-size:{12 + (i % 3) * 3}px"><CardIcon name="shard" size={14 + (i % 3) * 3} /></i>{/each}
                </div>
              </div>
            </div>
          </div>
        {:else if cur === 2}
          <div class="scn" style="--k:1.15">
            <div class="abs qw">
              <div class="supply">
                <span class="chip ca"><CardIcon name="energy" size={15} />{L('Energie', 'Energy')}</span>
                <span class="chip cb"><CardIcon name="token" size={15} />{L('Marke', 'Token')}</span>
              </div>
              {#each [[L('3 Packs öffnen', 'Open 3 packs'), 'fa', 'ba', 'energy', 'ya', '-68px', '-45px'], [L('2 Karten herstellen', 'Craft 2 cards'), 'fb', 'bb', 'token', 'yb', '0px', '-91px'], [L('Wonder Pick spielen', 'Play Wonder Pick'), 'fc2', '', '', '', '', '']] as [t, f, b, ic, y, fx, fy]}
                <div class="qr">
                  <span class="qt">{t}</span>
                  <span class="bar"><i class="fill {f}"></i></span>
                  {#if b}
                    <span class="claim {b}">{L('Abholen', 'Claim')}</span>
                    <span class="fly {y}" style="--fx:{fx};--fy:{fy}"><CardIcon name={ic as IconName} size={18} /></span>
                  {:else}<span class="claim off">1/3</span>{/if}
                </div>
              {/each}
            </div>
          </div>
        {:else if cur === 3}
          <div class="scn" style="--k:1.45">
            <div class="abs lrow">
              {#each idx as i}
                {@const o = [[168, 168, 168, 168], [0, 168, 168, 168], [0, 0, -112, 0], [-168, -168, -56, -168], [0, -168, -168, -168]][i]}
                <div class="lc" style="--o1:{o[0]}px;--o2:{o[1]}px;--o3:{o[2]}px;--o4:{o[3]}px">
                  <div class="flip" class:pick={i === 2}>
                    <div class="face"><BetlyCard card={at([K.c[0], K.u[0], K.h[0], K.x[0], K.c[1]], i === 2 ? 3 : i)} width={48} strength={0} /></div>
                    <div class="face bk"><BetlyCard card={K.c[0]} back width={48} strength={0} /></div>
                  </div>
                  {#if i === 2}<span class="glow2"></span><span class="ring"></span>{/if}
                </div>
              {/each}
            </div>
          </div>
        {:else if cur === 4}
          <div class="scn" style="--k:1.4">
            <div class="abs ma">
              <div class="neon">{L('SCHWARZMARKT', 'BLACK MARKET')}</div>
              <div class="shelf">
                {#each [[K.h[2], 15000, 560], [K.x[1] ?? K.x[0], 60000, 2800], [K.g[0], 250000, 14000]] as [card, cr, sh], i}
                  <div class="item" style="--i:{i}"><BetlyCard card={card as any} width={56} strength={0} />
                    <span class="price"><CardIcon name="credits" size={11} />{fmt(cr as number)}</span>
                    <span class="price sh"><CardIcon name="shard" size={11} />{fmt(sh as number)}</span></div>
                {/each}
              </div>
              <div class="cd"><CardIcon name="clock" size={14} /> 23:41:08</div>
            </div>
            <div class="abs mb">
              <div class="mix">
                {#each [-58, 0, 58] as hx, i}<div class="abs hv" style="--hx:{hx}px"><BetlyCard card={at(K.h, i)} width={52} strength={0} /></div>{/each}
                <div class="abs ul"><BetlyCard card={K.x[0]} width={52} strength={0} /></div>
              </div>
              <div class="eq">3 × <RarityMark rarity="holo" size={14} /> → <RarityMark rarity="ultra" size={14} /></div>
            </div>
          </div>
        {:else if cur === 5}
          <div class="scn" style="--k:1.3">
            <div class="abs av l"><b>A</b></div>
            <div class="abs av r"><b>B</b></div>
            <span class="abs tk l"><CardIcon name="token" size={20} /></span>
            <span class="abs tk r"><CardIcon name="token" size={20} /></span>
            <span class="abs arrows"><CardIcon name="trade" size={22} /></span>
            <div class="abs tc l"><BetlyCard card={K.c[2]} width={56} strength={0} /></div>
            <div class="abs tc r"><BetlyCard card={K.h[0]} width={56} strength={0} /></div>
          </div>
        {:else}
          <div class="scn" style="--k:1.3">
            <div class="abs dl">
              <div class="dscore"><b>3</b><i>:</i><b>3</b></div>
              <div class="drounds">
                {#each [1, 2, 3, 4, 5, 6] as n}<span class:w={n === 1 || n === 3 || n === 5} class:l={n === 2 || n === 6} class:d={n === 5}>{n}{#if n === 5}<em>×2</em>{/if}</span>{/each}
              </div>
              <div class="dbud"><i style="width:100%"></i><b>{BUDGET}/{BUDGET}</b></div>
              <div class="dnote">{L('Vorsprung entscheidet bei Gleichstand', 'Lead decides a tie')}</div>
            </div>
          </div>
        {/if}
      {/key}
      <button type="button" class="pp" onclick={() => (paused = !paused)} aria-label={paused ? L('Abspielen', 'Play') : L('Pausieren', 'Pause')} aria-pressed={paused}>
        <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
          {#if paused}<path d="M4 2.5v11l9-5.5z" />{:else}<path d="M3.5 2h3.2v12H3.5zM9.3 2h3.2v12H9.3z" />{/if}
        </svg>
      </button>
    </div>

    <h3><span class="num">{cur + 1}</span>{L(...chapters[cur].h)}</h3>
    <p>{L(...chapters[cur].p)}</p>
    <a class="go" href={chapters[cur].href}>{L(...chapters[cur].link)} <span aria-hidden="true">→</span></a>
  </section>
</div>

<div class="rar" aria-label={L('Seltenheiten', 'Rarities')}>
  {#each RARITY as r}
    <div class="rc"><RarityMark rarity={r.k} size={20} /><span class="rn">{r.n}</span><span class="rd"><CardIcon name="shard" size={13} /> {fmt(r.d)}</span></div>
  {/each}
</div>

<style>
  .guide { display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 18px; align-items: start; }
  .list { display: grid; gap: 6px; padding: 10px; align-content: start; }
  .list button { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); color: var(--muted); font: inherit; font-weight: 700; text-align: left; cursor: pointer;
    transition: transform .2s var(--ease-snap), background-color .2s var(--ease-snap), color .2s var(--ease-snap), border-color .2s var(--ease-snap); }
  .list button:hover { color: var(--text); border-color: var(--line-2); }
  .list button:active { transform: scale(.97); }
  .list button.on { color: var(--text); border-color: var(--accent); background: var(--surface-2); }
  .list button:focus-visible, .pp:focus-visible, .go:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .num { display: inline-grid; place-items: center; width: 22px; height: 22px; flex: none; border-radius: 50%; background: var(--surface-2); border: 1px solid var(--line-2); font-size: 12px; font-weight: 800; color: var(--text); }
  .on .num { background: var(--accent); border-color: var(--accent); color: var(--accent-ink); }
  .t { min-width: 0; }

  .panel { min-width: 0; scroll-margin-top: calc(var(--nav-h, 68px) + 80px); }
  .panel.flash { animation: flash 1.4s var(--ease-snap); }
  @keyframes flash { 0%, 100% { box-shadow: 0 0 0 0 transparent; } 20% { box-shadow: 0 0 0 3px var(--accent); } }
  .panel h3 { margin: 14px 0 6px; display: flex; align-items: center; gap: 10px; color: var(--text); font-size: 18px; }
  .panel p { margin: 0 0 12px; color: var(--muted); line-height: 1.55; max-width: 62ch; }
  .go { display: inline-flex; gap: 6px; padding: 9px 14px; border-radius: 10px; background: var(--accent); color: var(--accent-ink); font-weight: 800; text-decoration: none; transition: transform .2s var(--ease-snap); }
  .go:active { transform: scale(.96); }

  /* ---- clip stage ---- */
  .clip { position: relative; width: 100%; max-width: 560px; margin: 0 auto; aspect-ratio: 4 / 3; overflow: hidden; border-radius: 16px; container-type: inline-size; color: #f4eecb; box-shadow: inset 0 2px 18px #0009;
    background: radial-gradient(120% 90% at 50% 25%, var(--felt), var(--felt-2)); border: 1px solid var(--felt-line); }
  .scn { position: absolute; inset: 0; transform: scale(calc(var(--z, 1) * var(--k, 1))); animation: fadeS 6s infinite; }
  .abs { position: absolute; }
  .pp { position: absolute; right: 8px; bottom: 8px; z-index: 20; width: 32px; height: 32px; display: grid; place-items: center; border-radius: 50%; border: 1px solid #fff4; background: #0009; color: #fff; cursor: pointer; transition: transform .2s var(--ease-snap); }
  .pp:active { transform: scale(.92); }
  .clip :global(*), .clip { animation-play-state: paused; }
  .clip.run :global(*), .clip.run { animation-play-state: running; }
  .flip, .face { transform-style: preserve-3d; }
  .face { position: absolute; inset: 0; backface-visibility: hidden; }
  .face.bk { transform: rotateY(180deg); }

  /* 1 packs */
  .pk { left: 50%; top: 52%; translate: -50% -50%; opacity: 0; animation: pkA 6s infinite; }
  .fc { left: 50%; top: 54%; width: 58px; aspect-ratio: 5 / 7; translate: -50% -50%; transform: translate(var(--x), 0) rotate(var(--r)); animation: fanA 6s infinite; animation-delay: calc((var(--i) - 4) * 60ms); }
  .fc .flip { position: absolute; inset: 0; animation: flipA 6s infinite; }
  .glow { position: absolute; inset: -34%; border-radius: 50%; background: radial-gradient(circle, #ffd86acc, #ffd86a00 68%); opacity: .55; animation: glowA 6s infinite; z-index: -1; }
  @keyframes pkA {
    0% { opacity: 0; transform: scale(.9); animation-timing-function: var(--spring-snappy); }
    6% { opacity: 1; transform: scale(1) rotate(0); animation-timing-function: var(--ease-snap); }
    11% { transform: rotate(-5deg); } 15% { transform: rotate(5deg); } 19% { transform: rotate(-4deg); } 23% { transform: rotate(0); animation-timing-function: var(--spring-snappy); }
    29% { opacity: 1; transform: translateY(-10px) scale(1.06); animation-timing-function: var(--ease-snap); }
    37%, 100% { opacity: 0; transform: translateY(24px) scale(.9); }
  }
  @keyframes fanA {
    0%, 32% { opacity: 0; transform: translate(0, 0) rotate(0) scale(.9); animation-timing-function: var(--spring-snappy); }
    44%, 100% { opacity: 1; transform: translate(var(--x), 0) rotate(var(--r)) scale(1); }
  }
  @keyframes flipA { 0%, 50% { transform: rotateY(180deg); animation-timing-function: var(--spring-smooth); } 64%, 100% { transform: rotateY(0); } }
  @keyframes glowA { 0%, 60% { opacity: 0; transform: scale(.9); animation-timing-function: var(--spring-snappy); } 70% { opacity: 1; transform: scale(1.1); } 88%, 100% { opacity: .55; transform: scale(1); } }

  /* 2 album */
  .albw { left: 50%; top: 50%; translate: -50% -50%; padding-top: 72px; }
  .alb { display: grid; grid-template-columns: repeat(4, 46px); gap: 6px; }
  .slot { position: relative; width: 46px; aspect-ratio: 5 / 7; border: 1px dashed #fff5; border-radius: 4px; }
  .slot :global(.card) { position: absolute; inset: 0; }
  .dup { position: absolute; top: 0; right: 0; opacity: 0; animation: dupA 6s infinite; }
  .x2 { position: absolute; right: -6px; top: -6px; background: var(--gold); color: #1a1405; font-size: 11px; padding: 1px 5px; border-radius: 8px; }
  .drop { position: absolute; inset: 0; animation: dropA 6s infinite; }
  .craft { position: absolute; inset: 0; animation: craftA 6s infinite; }
  .shard { position: absolute; left: 50%; top: 50%; translate: -50% -50%; color: var(--gold); opacity: 0; display: grid; animation: shardA 6s infinite; }
  @keyframes dropA { 0%, 6% { opacity: 0; transform: translateY(-70px); animation-timing-function: var(--spring-snappy); } 18%, 100% { opacity: 1; transform: translateY(0); } }
  @keyframes dupA {
    0%, 22% { opacity: 0; transform: translateY(-10px) scale(.9); animation-timing-function: var(--spring-snappy); }
    30%, 40% { opacity: 1; transform: translateY(0) scale(1); animation-timing-function: var(--ease-snap); }
    46%, 100% { opacity: 0; transform: scale(1.08); }
  }
  @keyframes shardA {
    0%, 44% { opacity: 0; transform: translate(var(--sx), -142px) scale(.9); }
    46% { opacity: 1; transform: translate(var(--sx), -142px) scale(1); animation-timing-function: var(--spring-smooth); }
    70% { opacity: 1; transform: translate(0, 0) scale(1); }
    76%, 100% { opacity: 0; transform: translate(0, 0) scale(.9); }
  }
  @keyframes craftA { 0%, 72% { opacity: 0; transform: scale(.9); animation-timing-function: var(--spring-snappy); } 80%, 100% { opacity: 1; transform: scale(1); } }

  /* 3 quests */
  .qw { left: 50%; top: 50%; translate: -50% -50%; width: min(calc(100% - 24px), 340px); display: grid; gap: 8px; }
  .supply { display: flex; justify-content: flex-end; gap: 8px; height: 28px; margin-bottom: 4px; }
  .chip { display: inline-flex; align-items: center; justify-content: center; gap: 4px; width: 60px; border-radius: 14px; background: #0006; border: 1px solid #fff3; font-size: 11px; font-weight: 800; }
  .chip.ca { animation: chipA 6s infinite; } .chip.cb { animation: chipB 6s infinite; }
  .qr { position: relative; display: flex; align-items: center; gap: 8px; height: 38px; padding: 0 10px; border-radius: 10px; background: #0005; border: 1px solid #fff2; }
  .qt { flex: 1; min-width: 0; font-size: 12px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .bar { flex: 0 0 28%; height: 8px; border-radius: 4px; background: #fff2; overflow: hidden; }
  .fill { display: block; height: 100%; background: var(--gold); }
  .fa { animation: fillA 6s infinite; } .fb { animation: fillB 6s infinite; } .fc2 { transform: translateX(-34%); animation: fillC 6s infinite; }
  .claim { flex: none; width: 64px; text-align: center; font-size: 11px; font-weight: 800; padding: 4px 0; border-radius: 8px; background: var(--gold); color: #1a1405; opacity: .35; }
  .claim.off { background: #fff2; color: #f4eecb; opacity: 1; }
  .claim.ba { animation: btnA 6s infinite; } .claim.bb { animation: btnB 6s infinite; }
  .fly { position: absolute; right: 32px; top: 50%; margin-top: -9px; opacity: 0; color: var(--gold); display: grid; }
  .fly.ya { animation: flyA 6s infinite; } .fly.yb { animation: flyB 6s infinite; }
  @keyframes fillA { 0%, 6% { transform: translateX(-100%); animation-timing-function: var(--spring-smooth); } 26%, 100% { transform: translateX(0); } }
  @keyframes fillB { 0%, 12% { transform: translateX(-100%); animation-timing-function: var(--spring-smooth); } 40%, 100% { transform: translateX(0); } }
  @keyframes fillC { 0%, 8% { transform: translateX(-100%); animation-timing-function: var(--spring-smooth); } 34%, 100% { transform: translateX(-34%); } }
  @keyframes btnA { 0%, 24% { opacity: .35; } 30%, 38% { opacity: 1; transform: scale(1); } 41% { transform: scale(.94); animation-timing-function: var(--spring-snappy); } 46%, 54% { opacity: 1; transform: scale(1); } 58%, 100% { opacity: .35; } }
  @keyframes btnB { 0%, 40% { opacity: .35; } 46%, 62% { opacity: 1; transform: scale(1); } 65% { transform: scale(.94); animation-timing-function: var(--spring-snappy); } 69%, 78% { opacity: 1; transform: scale(1); } 82%, 100% { opacity: .35; } }
  @keyframes flyA { 0%, 42% { opacity: 0; transform: translate(0, 0); } 44% { opacity: 1; animation-timing-function: var(--spring-smooth); } 58% { opacity: 1; transform: translate(var(--fx), var(--fy)); } 60%, 100% { opacity: 0; transform: translate(var(--fx), var(--fy)); } }
  @keyframes flyB { 0%, 66% { opacity: 0; transform: translate(0, 0); } 68% { opacity: 1; animation-timing-function: var(--spring-smooth); } 82% { opacity: 1; transform: translate(var(--fx), var(--fy)); } 84%, 100% { opacity: 0; transform: translate(var(--fx), var(--fy)); } }
  @keyframes chipA { 0%, 56% { transform: scale(1); animation-timing-function: var(--spring-snappy); } 60% { transform: scale(1.18); } 70%, 100% { transform: scale(1); } }
  @keyframes chipB { 0%, 80% { transform: scale(1); animation-timing-function: var(--spring-snappy); } 84% { transform: scale(1.18); } 94%, 100% { transform: scale(1); } }

  /* 4 lucky pick */
  .lrow { left: 50%; top: 50%; translate: -50% -50%; display: flex; gap: 8px; }
  .lc { position: relative; width: 48px; aspect-ratio: 5 / 7; animation: shuf 6s infinite; }
  .lc .flip { position: absolute; inset: 0; transform: rotateY(180deg); animation: flipAll 6s infinite; }
  .lc .flip.pick { transform: rotateY(0); animation-name: flipC; }
  .glow2 { position: absolute; inset: -30%; z-index: -1; border-radius: 50%; background: radial-gradient(circle, #ffd86acc, #ffd86a00 68%); opacity: .6; animation: glowL 6s infinite; }
  .ring { position: absolute; inset: -5px; border: 2px solid var(--gold); border-radius: 8px; opacity: 0; animation: tapA 6s infinite; }
  @keyframes shuf {
    0%, 26% { transform: translateX(0); animation-timing-function: var(--spring-smooth); }
    34% { transform: translateX(var(--o1)); animation-timing-function: var(--spring-smooth); }
    42% { transform: translateX(var(--o2)); animation-timing-function: var(--spring-smooth); }
    50% { transform: translateX(var(--o3)); animation-timing-function: var(--spring-smooth); }
    58%, 100% { transform: translateX(var(--o4)); }
  }
  @keyframes flipAll { 0%, 10% { transform: rotateY(0); animation-timing-function: var(--spring-smooth); } 20%, 100% { transform: rotateY(180deg); } }
  @keyframes flipC { 0%, 10% { transform: rotateY(0); animation-timing-function: var(--spring-smooth); } 20%, 66% { transform: rotateY(180deg); animation-timing-function: var(--spring-snappy); } 78%, 100% { transform: rotateY(0); } }
  @keyframes tapA { 0%, 58% { opacity: 0; transform: scale(.9); } 62% { opacity: 1; transform: scale(1); animation-timing-function: var(--ease-snap); } 72%, 100% { opacity: 0; transform: scale(1.5); } }
  @keyframes glowL { 0%, 68% { opacity: 0; } 78%, 100% { opacity: .6; } }

  /* 5 black market */
  .ma, .mb { inset: 0; display: grid; place-content: center; justify-items: center; gap: 8px; }
  .ma { animation: aA 6s infinite; }
  .mb { opacity: 0; animation: bB 6s infinite; }
  .neon { font-weight: 900; letter-spacing: .14em; font-size: 15px; color: #ff9ad0; text-shadow: 0 0 6px #ff3d9a, 0 0 16px #ff3d9a; animation: neonA 6s infinite; }
  .shelf { display: flex; gap: 8px; }
  .item { display: grid; justify-items: center; gap: 4px; animation: slideA 6s infinite; animation-delay: calc((var(--i) - 2) * 60ms); }
  .price { display: inline-flex; align-items: center; gap: 3px; font-size: 10px; font-weight: 800; background: #0007; border: 1px solid #fff3; border-radius: 8px; padding: 1px 5px; white-space: nowrap; }
  .price.sh { color: #cdb5ff; }
  .cd { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; font-weight: 800; font-variant-numeric: tabular-nums; }
  .mix { position: relative; width: 52px; aspect-ratio: 5 / 7; }
  .hv { left: 0; top: 0; opacity: 0; animation: hvA 6s infinite; }
  .ul { left: 0; top: 0; animation: ulA 6s infinite; opacity: 0; }
  .eq { display: inline-flex; align-items: center; gap: 6px; font-weight: 900; font-size: 14px; color: var(--gold); letter-spacing: .06em; }
  @keyframes aA { 0% { opacity: 0; } 4%, 48% { opacity: 1; } 54%, 100% { opacity: 0; } }
  @keyframes bB { 0%, 52% { opacity: 0; } 58%, 92% { opacity: 1; } 99%, 100% { opacity: 0; } }
  @keyframes neonA { 0%, 2% { opacity: .2; } 4% { opacity: 1; } 6% { opacity: .3; } 8% { opacity: 1; } 10% { opacity: .5; } 12%, 100% { opacity: 1; } }
  @keyframes slideA { 0%, 10% { opacity: 0; transform: translateY(18px); animation-timing-function: var(--spring-snappy); } 24%, 100% { opacity: 1; transform: translateY(0); } }
  @keyframes hvA {
    0%, 54% { opacity: 0; transform: translateX(var(--hx)); animation-timing-function: var(--spring-snappy); }
    60%, 70% { opacity: 1; transform: translateX(var(--hx)); animation-timing-function: var(--spring-smooth); }
    78% { opacity: 1; transform: translateX(0) scale(.94); }
    82%, 100% { opacity: 0; transform: translateX(0) scale(.94); }
  }
  @keyframes ulA { 0%, 78% { opacity: 0; transform: scale(.9); animation-timing-function: var(--spring-snappy); } 86%, 100% { opacity: 1; transform: scale(1); } }

  /* 6 trading */
  .av { top: 14%; width: 44px; height: 44px; translate: -50% 0; border-radius: 50%; display: grid; place-items: center; background: var(--surface-2); border: 2px solid var(--gold); color: var(--text); font-size: 18px; }
  .av.l, .tk.l, .tc.l { left: 22%; } .av.r, .tk.r, .tc.r { left: 78%; }
  .tk { top: 17%; translate: 24px 0; color: var(--gold); display: grid; opacity: .3; animation: tokA 6s infinite; }
  .arrows { left: 50%; top: 22%; translate: -50% 0; opacity: .8; display: grid; }
  .tc { top: 40%; translate: -50% 0; --dx: 56cqw; }
  .tc.l { transform: translateX(var(--dx)); animation: swapL 6s infinite; }
  .tc.r { transform: translateX(calc(var(--dx) * -1)); animation: swapR 6s infinite; }
  @keyframes tokA { 0%, 44% { opacity: 1; transform: translateY(0); animation-timing-function: var(--spring-smooth); } 58%, 100% { opacity: .3; transform: translateY(-10px); } }
  @keyframes swapL {
    0%, 30% { transform: translate(0, 0); animation-timing-function: var(--spring-smooth); }
    42% { transform: translate(calc(var(--dx) * .5), -22px); animation-timing-function: var(--spring-smooth); }
    56%, 100% { transform: translate(var(--dx), 0); }
  }
  @keyframes swapR {
    0%, 30% { transform: translate(0, 0); animation-timing-function: var(--spring-smooth); }
    42% { transform: translate(calc(var(--dx) * -.5), -22px); animation-timing-function: var(--spring-smooth); }
    56%, 100% { transform: translate(calc(var(--dx) * -1), 0); }
  }
  .dl { left: 50%; top: 50%; translate: -50% -50%; display: grid; gap: 10px; justify-items: center; width: 300px; }
  .dscore { display: flex; gap: 12px; align-items: baseline; font-size: 34px; font-weight: 900; color: var(--gold); }
  .dscore i { font-style: normal; opacity: .6; }
  .drounds { display: flex; gap: 6px; }
  .drounds span { position: relative; width: 38px; padding: 6px 0; text-align: center; font-weight: 800; font-size: 13px; border-radius: 8px; background: #0005; border: 1px solid #fff3; }
  .drounds .w { background: #d8a64033; border-color: var(--gold); } .drounds .l { background: #ff6b5a2a; border-color: #ff6b5a99; }
  .drounds em { position: absolute; right: -5px; top: -9px; padding: 0 5px; border-radius: 99px; background: var(--accent); color: var(--accent-ink); font-style: normal; font-size: 10px; }
  .dbud { position: relative; width: 100%; height: 22px; border-radius: 99px; background: #0006; overflow: hidden; display: grid; place-items: center; font-size: 12px; }
  .dbud i { position: absolute; inset: 0 auto 0 0; background: var(--accent); opacity: .8; animation: dgrow 6s infinite; }
  .dbud b { position: relative; }
  .dnote { font-size: 12px; opacity: .8; }
  @keyframes dgrow { 0% { width: 0; } 30%, 100% { width: 100%; } }
  @keyframes fadeS { 0% { opacity: 0; } 5%, 93% { opacity: 1; } 100% { opacity: 0; } }

  /* rarity strip */
  .rar { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; margin-top: 16px; }
  .rc { display: grid; justify-items: center; gap: 3px; padding: 10px 6px; background: var(--surface); border: 1px solid var(--line); border-radius: 12px; text-align: center; }
  .rn { color: var(--text); font-size: 12px; font-weight: 800; }
  .rd { display: inline-flex; align-items: center; gap: 3px; color: var(--muted); font-size: 12px; font-variant-numeric: tabular-nums; }

  @media (max-width: 700px) {
    .guide { grid-template-columns: minmax(0, 1fr); }
    .list { display: flex; overflow-x: auto; scroll-snap-type: x proximity; padding-bottom: 4px; }
    .list button { flex: none; scroll-snap-align: start; }
    .rar { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  }
  @media (max-width: 560px) { .panel, .list { padding: 10px; } }

  @media (prefers-reduced-motion: reduce) {
    .panel.flash { animation: none; }
    .clip :global(*), .clip, .scn, .list button, .go { animation: none !important; transition: none !important; }
    .pp { display: none; }
  }
</style>
