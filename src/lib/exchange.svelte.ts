// The question before a claim would exchange energy or tokens for credits.
import { ask, fmt, settings } from './state.svelte';
import { EXCHANGE } from './overflow';
const L = (de: string, en: string) => (settings.lang === 'de' ? de : en);

export function askExchange(over: { energy: number; tokens: number }, no = L('Behalten, noch nicht abholen', 'Keep, do not claim yet')) {
  const what = [over.energy && L(`${over.energy} Energie`, `${over.energy} energy`), over.tokens && L(`${over.tokens} Marke(n)`, `${over.tokens} token(s)`)].filter(Boolean).join(' + ');
  const credits = fmt((over.energy + over.tokens) * EXCHANGE);
  return ask({
    title: L('Speicher voll', 'Storage full'),
    text: L(`${what} passen nicht mehr hinein. Gegen ${credits} Credits eintauschen?`, `${what} do not fit. Exchange for ${credits} credits?`),
    yes: L('Eintauschen', 'Exchange'), no,
  });
}
