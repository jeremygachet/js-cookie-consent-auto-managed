/** Names of the built-in templates. Any other name gives the look of `card`, for a template of your own. */
export const TEMPLATES = ["card", "bar", "glass", "center", "paper", "arcade"] as const;

/** Name of a built-in template. */
export type Template = (typeof TEMPLATES)[number];

/**
 * A template only sets `--t-*` defaults, which the `--consent-*` variables of the site override, and the few layout
 * rules it needs. A rule that has to set a property itself reads the public variable first. It never styles accept and refuse separately. `card` is the look of the shared stylesheet.
 */
export const templateCss = `
/* bar: a dark strip across the bottom of the page, in three columns on a large screen */
:host([data-template="bar"]) .surface, :host([data-template="bar"]) .floating {
  --t-surface: light-dark(#1b2233, #262d3f); --t-text: #f1f3f9; --t-accent: #f1f3f9; --t-accent-text: #1b2233;
  --t-border: light-dark(#465069, #525c76); --t-radius: 0px; --t-button-radius: 6px;
  --t-shadow: 0 -10px 36px rgb(18 24 44 / .22); --t-enter: consent-slide; --t-duration: .45s;
}
:host([data-template="bar"]) .surface { --t-width: 100%; --t-offset: 0px; --t-inset: auto auto 0 0; --t-panel-radius: 12px; }
:host([data-template="bar"]) .banner {
  --safe: env(safe-area-inset-bottom, 0px);
  border-width: var(--consent-border-width, 0px); padding-bottom: calc(var(--space) + var(--safe));
}
@media (min-width: 900px) {
  :host([data-template="bar"]) .banner {
    display: grid; grid-template-columns: minmax(0, 860px) 290px; justify-content: center; align-items: center; gap: 48px;
  }
  :host([data-template="bar"]) .words { display: grid; grid-template: auto 1fr / 1fr 1fr; column-gap: 40px; }
  :host([data-template="bar"]) .words p { margin: 0; }
  :host([data-template="bar"]) .purposes { grid-area: 1 / 2 / 3 / 3; align-self: center; margin: 0; }
  :host([data-template="bar"]) .purposes li:first-child { border-top: 0; }
  :host([data-template="bar"]) .banner .actions { margin: 0; gap: 4px 8px; }
}
@keyframes consent-slide { from { transform: translateY(100%); } }

/* glass: a pane that takes the colours of the page, with a lit upper edge */
:host([data-template="glass"]) .surface, :host([data-template="glass"]) .floating {
  --t-surface: light-dark(#ffffff, #10131f); --t-text: light-dark(#10131f, #ffffff);
  --t-accent: light-dark(#10131f, #ffffff); --t-accent-text: light-dark(#ffffff, #10131f);
  --t-border: light-dark(rgb(16 19 31 / .16), rgb(255 255 255 / .24)); --t-button-radius: 999px;
}
:host([data-template="glass"]) .surface {
  --t-opacity: 66%; --t-blur: 28px; --t-saturate: 1.7; --t-radius: 30px; --t-width: 580px; --t-space: 26px;
  --t-inset: auto var(--offset) var(--edge); --t-margin: 0 auto;
  --t-shadow: 0 30px 70px -12px rgb(16 19 31 / .38), inset 0 1.5px 0 light-dark(#ffffff, rgb(255 255 255 / .45)),
    inset 0 0 28px light-dark(rgb(255 255 255 / .55), rgb(255 255 255 / .06));
  --t-enter: consent-focus; --t-enter-panel: consent-focus; --t-duration: .6s;
}
:host([data-template="glass"]) .banner { --t-muted: var(--text); }
@supports not (backdrop-filter: blur(1px)) { :host([data-template="glass"]) .surface { --t-opacity: 97%; } }
@media (max-width: 480px), (max-height: 600px) {
  :host([data-template="glass"]) .banner .actions {
    background: color-mix(in srgb, var(--surface) 96%, transparent);
  }
}
@keyframes consent-focus { from { opacity: 0; filter: blur(14px); transform: scale(1.04); } }

/* center: in the middle of the screen under a bitten cookie, without locking the page */
:host([data-template="center"]) .surface {
  --t-width: 500px; --t-space: 32px; --t-radius: 28px; --t-button-radius: 999px;
  --t-shadow: 0 0 0 100vmax rgb(18 24 44 / .42), 0 30px 80px rgb(0 0 0 / .35);
  --t-enter: consent-pop; --t-enter-panel: consent-pop; --t-duration: .5s; --t-easing: cubic-bezier(.3, 1.5, .5, 1);
  --t-inset: 0; --t-margin: auto;
}
:host([data-template="center"]) .banner { --t-title-size: 1.6em; --t-align: center; }
:host([data-template="center"]) .banner::before {
  content: ""; display: block; width: 72px; height: 72px; margin: 0 auto 16px; border-radius: 50%;
  background:
    radial-gradient(circle at 30% 32%, #5a3218 6px, transparent 6.5px), radial-gradient(circle at 60% 48%, #5a3218 5px, transparent 5.5px),
    radial-gradient(circle at 34% 68%, #5a3218 5px, transparent 5.5px), radial-gradient(circle at 66% 76%, #5a3218 6px, transparent 6.5px),
    radial-gradient(circle at 48% 20%, #5a3218 3px, transparent 3.5px), radial-gradient(circle at 46% 44%, #e2a765 62%, #c98645 63%);
  mask: radial-gradient(circle at 94% 22%, transparent 17px, #000 17.5px);
}
:host([data-template="center"]) .banner p { text-wrap: pretty; }
@media (max-height: 700px) { :host([data-template="center"]) .banner::before { display: none; } }
@keyframes consent-pop { from { opacity: 0; transform: scale(.8); } }

/* paper: a page of a French school notebook, squared, with its red margin, for stories and children's sites */
:host([data-template="paper"]) .surface, :host([data-template="paper"]) .floating {
  --t-surface: light-dark(#fffefa, #1f2547); --t-text: light-dark(#222c5c, #eef0ff);
  --t-accent: light-dark(#2f49b8, #ffd566); --t-accent-text: light-dark(#ffffff, #262148);
  --t-border: light-dark(#2f49b8, #8e9be0); --t-border-width: 2px;
  --t-radius: 28px 22px 30px 20px / 22px 30px 20px 28px; --t-button-radius: 18px 14px 20px 15px / 15px 20px 14px 18px;
  --t-font: "Nunito", "Quicksand", ui-rounded, system-ui, sans-serif; --t-font-size: 16px;
  --t-shadow: 0 7px 0 -1px light-dark(#dfe4f7, #141936), 0 8px 0 0 var(--border), 0 26px 40px -6px rgb(34 44 92 / .3);
  --t-enter: consent-drop; --t-enter-panel: consent-drop; --t-duration: .8s; --t-easing: ease-out;
}
:host([data-template="paper"]) .surface {
  --margin: 30px; --rule: color-mix(in srgb, var(--border) 13%, transparent); --t-margin: 0 0 8px;
  --t-background-image:
    linear-gradient(90deg, transparent calc(var(--margin) - 2px), light-dark(#e8697a, #f08a98) 0 var(--margin), transparent 0),
    repeating-linear-gradient(transparent 0 23px, var(--rule) 23px 24px), repeating-linear-gradient(90deg, transparent 0 23px, var(--rule) 23px 24px);
}
:host([data-template="paper"]) .banner, :host([data-template="paper"]) .panel { padding-left: calc(var(--margin) + 16px); }
:host([data-template="paper"]) .purposes li { border-top-style: dashed; }
@media (max-width: 480px), (max-height: 600px) {
  :host([data-template="paper"]) .surface { --margin: 14px; }
  :host([data-template="paper"]) .banner, :host([data-template="paper"]) .panel { padding-left: 26px; }
  :host([data-template="paper"]) .actions { margin-left: -26px; padding-left: 26px; }
}
@media (min-width: 481px) { :host([data-template="paper"]) .panel .actions { margin-left: calc(-16px - var(--margin)); padding-left: calc(16px + var(--margin)); } }
@keyframes consent-drop {
  from { opacity: 0; transform: translateY(-48px) rotate(-7deg); }
  55% { opacity: 1; transform: translateY(0) rotate(3deg); }
  78% { transform: rotate(-1.4deg); }
}

/* arcade: stepped pixel corners, a title screen header and a menu cursor, for games */
:host([data-template="arcade"]) .surface, :host([data-template="arcade"]) .floating {
  --t-surface: #221a5c; --t-text: #ffffff; --t-accent: #ffd83d; --t-accent-text: #221a5c; --t-border: #ff6f9c;
  --t-border-width: 0px; --t-radius: 0px; --t-button-radius: 0px; --t-width: 480px; --t-offset: 24px;
  --t-font: "Press Start 2P", ui-monospace, "Cascadia Mono", Menlo, Consolas, monospace; --t-font-size: 14px;
  --t-shadow: 0 -4px 0 var(--border), 0 4px 0 var(--border), -4px 0 0 var(--border), 4px 0 0 var(--border), 10px 10px 0 rgb(12 8 40 / .5);
  --t-secondary-line: none; --t-button-shadow: inset 0 4px 0 rgb(255 255 255 / .55), inset 0 -5px 0 rgb(34 26 92 / .32);
  --t-enter: consent-insert; --t-enter-panel: consent-insert; --t-duration: .5s; --t-easing: steps(6, end);
}
:host([data-template="arcade"]) .panel { width: calc(100% - 16px); max-height: calc(100% - 16px); }
:host([data-template="arcade"]) h2 {
  margin: calc(-1 * var(--space)) calc(-1 * var(--space)) 14px; padding: 12px var(--space);
  background: var(--border); color: var(--surface); letter-spacing: 0;
}
:host([data-template="arcade"]) .purposes li { border-top: 2px dotted color-mix(in srgb, var(--text) 45%, var(--surface)); }
:host([data-template="arcade"]) button { position: relative; }
:host([data-template="arcade"]) .choice { border-width: var(--consent-button-border-width, 0px); }
:host([data-template="arcade"]) .choice:active { box-shadow: inset 0 5px 0 rgb(34 26 92 / .32); transform: none; }
:host([data-template="arcade"]) .choice {
  clip-path: polygon(4px 0, calc(100% - 4px) 0, calc(100% - 4px) 4px, 100% 4px, 100% calc(100% - 4px), calc(100% - 4px) calc(100% - 4px), calc(100% - 4px) 100%, 4px 100%, 4px calc(100% - 4px), 0 calc(100% - 4px), 0 4px, 4px 4px);
}
/* clip-path would cut an outer focus ring */
:host([data-template="arcade"]) .choice:focus-visible { clip-path: none; }
:host([data-template="arcade"]) .banner .secondary::before { content: "\\25B6"; margin-right: 10px; color: var(--accent); }
:host([data-template="arcade"]) input { border-radius: 0; }
:host([data-template="arcade"]) input::before { border-radius: 0; }
@keyframes consent-insert { from { transform: translateY(calc(100% + 40px)); } }
`;
