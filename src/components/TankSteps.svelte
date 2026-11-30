<script lang="ts">
  // Pappkameraden explained in seven short films played by the game itself.
  import GuideSteps, { type Step } from './GuideSteps.svelte';
  import TankScene from './TankScene.svelte';
  import { settings } from '../lib/state.svelte';
  import { missionOfNormal } from '../games/tanks';
  let { ondone }: { ondone?: () => void } = $props();
  const L = (a: string, b: string) => (settings.lang === 'de' ? a : b);
  // no spoilers: the phantom (13th mission) and the boss (5th) only show up once the campaign got that far (same rule as the enemy list)
  const best: number = (() => { try { return JSON.parse(localStorage.getItem('betly:tanks') || '{}').best ?? 0; } catch { return 0; } })();
  const seen = (mission: number) => best + 1 >= mission;
  const steps: Step[] = $derived([
    { h: L('Fahren', 'Driving'), scene: s0, p: L('Mit WASD oder den Pfeiltasten fährst du, der Turm folgt der Maus. Deine Ketten hinterlassen Spuren auf dem Karton. Am Handy: Stick unten links.', 'WASD or the arrow keys drive, the turret follows the mouse. Your treads leave marks on the cardboard. On a phone: the stick bottom left.') },
    { h: L('Schiessen', 'Shooting'), scene: s1, p: L('Klick schiesst dorthin, wo das Fadenkreuz ist (am Handy: tippen). Zwischen zwei Schüssen vergeht ein Moment, und höchstens 5 Geschosse sind gleichzeitig unterwegs.', 'A click fires where the cross hair is (on a phone: tap). There is a short pause between shots, and at most 5 of your shells can be on their way at once.') },
    { h: L('Abpraller', 'Bank shots'), scene: s2, p: L('Geschosse prallen einmal von Wänden ab. Hier verdeckt der Block das Ziel: der Schuss geht an der oberen Wand vorbei in den Bogen. Aber pass auf: auch dich selbst.', 'Shells bounce once off walls. Here the block hides the target: the shot goes up, off the top wall and down onto it. But careful: yourself too.') },
    { h: L('Minen', 'Mines'), scene: s3, p: L('Leertaste oder Rechtsklick legt eine Mine. Sie geht hoch, wenn ein Gegner vorbeifährt, wenn man sie anschiesst oder nach 10 Sekunden, und sprengt die Kartons weg. Schnell weg!', 'Space or right click lays a mine. It goes off when an enemy rolls by, when shot or after 10 seconds, and blows the cardboard boxes away. Get away fast!') },
    { h: L('Abwehren', 'Blocking'), scene: s4, p: L('Geschosse schiessen sich gegenseitig ab. Schiess einem Geschoss entgegen, das auf dich zukommt.', 'Shells shoot each other down. Fire at a shell that is coming at you.') },
    seen(missionOfNormal(10) + 1) && { h: L('Das Phantom', 'The phantom'), scene: s5, p: L('Manche Gegner werden unsichtbar. Nur ihre Kettenspuren am Boden verraten, wo sie gerade fahren.', 'Some enemies turn invisible. Only their tread marks on the floor show where they are.') },
    seen(5) && { h: L('Der Boss', 'The boss'), scene: s6, p: L('Jede 5. Mission wartet ein Boss: grösser und langsamer als die anderen, und er hält mehrere Treffer aus, bei jedem Treffer blitzt er auf. Eine Mine zählt doppelt. Er rammt, wenn du ihm zu nah kommst, und wehrt mit einem Schutzimpuls (Taste F) Geschosse ab. Schalte zuerst seine Eskorte aus.', 'Every 5th mission has a boss: bigger and slower than the others, and it takes several hits, flashing at each one. A mine counts double. It rams you if you get too close and swats shells away with a flare (key F). Take out its escort first.') },
  ].filter((x): x is Step => !!x));
</script>

{#snippet s0()}<TankScene n={0} />{/snippet}
{#snippet s1()}<TankScene n={1} />{/snippet}
{#snippet s2()}<TankScene n={2} />{/snippet}
{#snippet s3()}<TankScene n={3} />{/snippet}
{#snippet s4()}<TankScene n={4} />{/snippet}
{#snippet s5()}<TankScene n={5} />{/snippet}
{#snippet s6()}<TankScene n={6} />{/snippet}

<GuideSteps {steps} lang={settings.lang} {ondone} />
