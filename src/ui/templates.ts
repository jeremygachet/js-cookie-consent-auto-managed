/** Names of the built-in templates. */
export const TEMPLATES = ["card", "bar", "glass", "center", "paper", "arcade"] as const;

/** Name of a built-in template. */
export type Template = (typeof TEMPLATES)[number];

/**
 * A template only sets `--t-*` defaults, which the `--consent-*` variables of the site override, and the few layout
 * rules it needs. It never styles accept and refuse separately. `card` is the look of the shared stylesheet.
 */
export const templateCss = `
/* bar: a strip across the bottom of the page, which slides up */
:host([data-template="bar"]) .surface {
  --t-width: 100%; --t-offset: 0px; --t-radius: 0px; --t-button-radius: 6px; --t-shadow: 0 -6px 28px rgb(0 0 0 / .16);
  --t-enter: consent-slide; --t-duration: .45s;
}
:host([data-template="bar"]) .banner {
  --safe: env(safe-area-inset-bottom, 0px);
  bottom: 0; border-width: var(--border-width) 0 0; padding-bottom: calc(var(--space) + var(--safe));
}
:host([data-template="bar"]) .panel { border-radius: var(--consent-radius, 10px); }
@media (min-width: 900px) {
  :host([data-template="bar"]) .banner { display: flex; align-items: center; justify-content: center; gap: 40px; }
  :host([data-template="bar"]) .words { flex: 0 1 680px; }
  :host([data-template="bar"]) .actions { flex: 0 0 340px; margin: 0; }
}
@keyframes consent-slide { from { transform: translateY(100%); } }

/* glass: a translucent sheet that comes into focus */
:host([data-template="glass"]) .surface {
  --t-surface: light-dark(#f7f9ff, #10131f); --t-text: light-dark(#10131f, #f4f6ff);
  --t-accent: light-dark(#10131f, #f4f6ff); --t-accent-text: light-dark(#ffffff, #10131f);
  --t-border: light-dark(rgb(16 19 31 / .2), rgb(255 255 255 / .28));
  --t-opacity: 80%; --t-blur: 22px; --t-radius: 26px; --t-button-radius: 16px; --t-width: 560px; --t-space: 24px;
  --t-shadow: 0 24px 60px rgb(16 19 31 / .3), inset 0 1px 0 rgb(255 255 255 / .5);
  --t-enter: consent-focus; --t-enter-panel: consent-focus; --t-duration: .6s;
}
:host([data-template="glass"]) .banner { right: var(--offset); margin-inline: auto; }
@keyframes consent-focus { from { opacity: 0; filter: blur(14px); transform: scale(1.04); } }

/* center: in the middle of the screen, without locking the page */
:host([data-template="center"]) .surface {
  --t-width: 520px; --t-space: 32px; --t-radius: 20px; --t-button-radius: 999px;
  --t-shadow: 0 0 0 100vmax rgb(0 0 0 / .32), 0 30px 80px rgb(0 0 0 / .4);
  --t-enter: consent-pop; --t-enter-panel: consent-pop; --t-duration: .5s; --t-easing: cubic-bezier(.3, 1.5, .5, 1);
}
:host([data-template="center"]) .banner { inset: 0; margin: auto; height: fit-content; }
@keyframes consent-pop { from { opacity: 0; transform: scale(.8); } }

/* paper: a warm note, slightly tilted when it lands, for stories and children's sites */
:host([data-template="paper"]) .surface, :host([data-template="paper"]) .floating {
  --t-surface: light-dark(#fff8e7, #2b2433); --t-text: light-dark(#3a2a1c, #fbeed6);
  --t-accent: light-dark(#a63a2b, #ffc46b); --t-accent-text: light-dark(#ffffff, #33230a);
  --t-border: light-dark(#a63a2b, #ffc46b); --t-border-width: 2px;
  --t-radius: 28px 22px 30px 20px / 22px 30px 20px 28px; --t-button-radius: 18px 14px 20px 15px / 15px 20px 14px 18px;
  --t-font: "Nunito", "Quicksand", ui-rounded, system-ui, sans-serif; --t-font-size: 16px;
  --t-shadow: 0 10px 0 -2px rgb(58 42 28 / .14), 0 16px 32px rgb(58 42 28 / .22);
  --t-enter: consent-drop; --t-enter-panel: consent-drop; --t-duration: .8s; --t-easing: ease-out;
}
@keyframes consent-drop {
  from { opacity: 0; transform: translateY(-48px) rotate(-7deg); }
  55% { opacity: 1; transform: translateY(0) rotate(3deg); }
  78% { transform: rotate(-1.4deg); }
}

/* arcade: hard pixels and stepped motion, for games */
:host([data-template="arcade"]) .surface, :host([data-template="arcade"]) .floating {
  --t-surface: #14102b; --t-text: #f3f0ff; --t-accent: #ffe14d; --t-accent-text: #14102b; --t-border: #37e6c4;
  --t-border-width: 4px; --t-radius: 0px; --t-button-radius: 0px; --t-width: 480px;
  --t-font: "Press Start 2P", ui-monospace, "Cascadia Mono", Menlo, Consolas, monospace; --t-font-size: 14px;
  --t-shadow: 8px 8px 0 rgb(0 0 0 / .55);
  --t-enter: consent-insert; --t-enter-panel: consent-insert; --t-duration: .5s; --t-easing: steps(6, end);
}
:host([data-template="arcade"]) .purposes { list-style: "> "; }
:host([data-template="arcade"]) .choice { box-shadow: inset -4px -4px 0 rgb(0 0 0 / .28); }
:host([data-template="arcade"]) .choice:active { box-shadow: inset 4px 4px 0 rgb(0 0 0 / .28); transform: none; }
:host([data-template="arcade"]) input { border-radius: 0; }
:host([data-template="arcade"]) input::before { border-radius: 0; }
@keyframes consent-insert { from { transform: translateY(calc(100% + 40px)); } }
`;
