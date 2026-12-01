<script lang="ts">
  // One line on the end screen: was the round ranked, and what did the server say.
  import { settings } from '../lib/state.svelte';
  import type { Outcome } from '../lib/ranks.svelte';
  let { res, record = false }: { res: Outcome; record?: boolean } = $props();
  const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);
  const WHY: Record<string, [string, string]> = {
    version: ['alte Version, bitte neu laden', 'old version, please reload'],
    too_low: ['Wert zu niedrig', 'score too low'],
    too_short: ['zu kurz', 'too short'],
    too_high: ['Wert zu hoch', 'score too high'],
    too_fast: ['zu schnell', 'too fast'],
  };
  const text = $derived.by(() => {
    if (res === null) return L('nicht gewertet', 'not ranked');
    if (res === 'wait') return L('Wertung wird gesendet …', 'Sending score …');
    if (res === 'fail') return L('Wertung nicht erreichbar', 'ranking unreachable');
    if (res.status === 'rejected') { const w = WHY[res.reason ?? '']; return L('abgelehnt: ', 'rejected: ') + (w ? L(w[0], w[1]) : res.reason ?? '?'); }
    if (res.status === 'pending') return L('Gewertet · wird noch geprüft', 'Ranked · being checked');
    const place = res.rank ? L(`Platz ${res.rank} gesamt`, `rank ${res.rank} overall`) : '';
    return [record ? L('Neuer Rekord', 'New record') : L('Gewertet', 'Ranked'), place].filter(Boolean).join(' · ');
  });
  const bad = $derived(res !== null && res !== 'wait' && (res === 'fail' || res.status === 'rejected'));
</script>

<p class="rnote" class:bad class:off={res === null} role="status">{#if res !== null && res !== 'wait' && res !== 'fail' && res.status === 'verified'}🏆 {/if}{text}</p>

<style>
  .rnote { margin: 4px 0 0; font-size: 0.82rem; font-weight: 600; color: var(--gold); }
  .rnote.off { color: var(--muted); font-weight: 500; }
  .rnote.bad { color: #ff8a8a; }
</style>
