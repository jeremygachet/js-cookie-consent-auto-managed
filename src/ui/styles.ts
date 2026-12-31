/**
 * Structure shared by every template. Each visual decision reads a public `--consent-*` variable first, then the
 * `--t-*` value of the template, so that a site can set variables on `:root` whatever the template.
 */
export const css = `
:host { all: initial; color-scheme: inherit; }
@media print { :host { display: none; } }
* { box-sizing: border-box; }
.surface, .floating {
  --surface: var(--consent-surface, var(--t-surface, light-dark(#ffffff, #17181c)));
  --text: var(--consent-text, var(--t-text, light-dark(#1b1c20, #f1f1f3)));
  --accent: var(--consent-accent, var(--t-accent, light-dark(#23315a, #c3d0ff)));
  --accent-text: var(--consent-accent-text, var(--t-accent-text, light-dark(#ffffff, #131a30)));
  --border: var(--consent-border, var(--t-border, light-dark(#d5d8e0, #3a3d47)));
  --opacity: var(--consent-opacity, var(--t-opacity, 100%));
  --blur: var(--consent-blur, var(--t-blur, 0px));
  --radius: var(--consent-radius, var(--t-radius, 18px));
  --button-radius: var(--consent-button-radius, var(--t-button-radius, 10px));
  --border-width: var(--consent-border-width, var(--t-border-width, 1px));
  --shadow: var(--consent-shadow, var(--t-shadow, 0 1px 2px rgb(18 24 44 / .1), 0 18px 48px -8px rgb(18 24 44 / .28)));
  --title-font: var(--consent-title-font, var(--t-title-font, inherit));
  --space: var(--consent-space, var(--t-space, 20px));
  --width: var(--consent-width, var(--t-width, 440px));
  --offset: var(--consent-offset, var(--t-offset, 16px));
  --duration: var(--consent-duration, var(--t-duration, .4s));
  --easing: var(--consent-easing, var(--t-easing, cubic-bezier(.2, .9, .3, 1)));
  --z: var(--consent-z, 2147483000);
  --muted: var(--consent-muted, var(--t-muted, color-mix(in srgb, var(--text) 80%, var(--surface))));
  --focus: var(--consent-focus, var(--t-focus, var(--text)));
  --background-image: var(--consent-background-image, var(--t-background-image, none));
  --saturate: var(--consent-saturate, var(--t-saturate, 1));
  --panel-radius: var(--consent-panel-radius, var(--consent-radius, var(--t-panel-radius, var(--radius))));
  --panel-width: var(--consent-panel-width, var(--t-panel-width, 720px));
  --title-size: var(--consent-title-size, var(--t-title-size, 1.3em));
  --title-weight: var(--consent-title-weight, var(--t-title-weight, 700));
  --align: var(--consent-align, var(--t-align, start));
  --button-weight: var(--consent-button-weight, var(--t-button-weight, 600));
  --button-transform: var(--consent-button-transform, var(--t-button-transform, none));
  --button-border-width: var(--consent-button-border-width, var(--t-button-border-width, 2px));
  --button-height: max(44px, var(--consent-button-height, var(--t-button-height, 44px)));
  --button-shadow: var(--consent-button-shadow, var(--t-button-shadow, none));
  --edge: calc(var(--offset) + env(safe-area-inset-bottom, 0px));
  --inset: var(--consent-inset, var(--t-inset, auto auto var(--edge) var(--offset)));
  --outer: var(--consent-margin, var(--t-margin, 0));
  --background: color-mix(in srgb, var(--surface) var(--opacity), transparent);
  font: var(--consent-font-size, var(--t-font-size, 15px))/var(--consent-line-height, var(--t-line-height, 1.5)) var(--consent-font, var(--t-font, system-ui, sans-serif));
  color: var(--text);
}
[hidden] { display: none !important; }
.banner {
  position: fixed; z-index: var(--z); inset: var(--inset); margin: var(--outer); height: fit-content;
  width: min(var(--width), 100% - 2 * var(--offset)); max-height: min(80vh, 100% - 2 * var(--offset)); overflow: auto; overscroll-behavior: contain; padding: var(--space);
  background: var(--background-image) var(--background); backdrop-filter: blur(var(--blur)) saturate(var(--saturate));
  border: var(--border-width) solid var(--border); border-radius: var(--radius); box-shadow: var(--shadow);
}
p { margin: 0 0 12px; }
/* The purposes read as a small table: what on the left, why on the right. */
.purposes { margin: 0; padding: 0; list-style: none; font-size: .9375em; }
.purposes li { display: grid; grid-template-columns: 9.5em 1fr; gap: 12px; padding: 7px 0; border-top: 1px solid var(--border); }
.colon { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
a { color: inherit; text-decoration: underline; text-underline-offset: 2px; }
.actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
button {
  font: inherit; font-weight: var(--button-weight); text-transform: var(--button-transform); min-height: var(--button-height); min-width: 44px; padding: 8px 6px; cursor: pointer;
  border: var(--button-border-width) solid var(--accent); border-radius: var(--button-radius); background: transparent; color: var(--text);
}
.choice { flex: 1 1 110px; background: var(--accent); color: var(--accent-text); box-shadow: var(--button-shadow); }
.secondary { flex: 1 1 100%; }
.banner .secondary { border-color: var(--t-secondary-border, transparent); text-decoration: var(--t-secondary-line, underline); text-underline-offset: 4px; margin-block: -4px -10px; }
.panel .secondary { flex: 1 1 110px; }
:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
.panel:focus-visible { outline: none; }
.backdrop {
  position: fixed; inset: 0; z-index: var(--z); display: flex; align-items: center; justify-content: center;
  padding: 12px; background: var(--consent-backdrop, var(--t-backdrop, rgb(0 0 0 / .55)));
}
.panel {
  width: 100%; max-width: var(--panel-width); max-height: 100%; overflow: auto; overscroll-behavior: contain; padding: var(--space);
  background: var(--background-image) var(--surface); border: var(--border-width) solid var(--border); border-radius: var(--panel-radius); box-shadow: var(--shadow);
}
/*
 * The buttons stay in view while the text scrolls under them. The negative offsets cover the padding of the scroller,
 * and scroll-padding keeps a focused switch above the buttons. --safe is the area of the home indicator, on "bar".
 */
.panel { scroll-padding-bottom: 200px; }
.panel .actions {
  position: sticky; bottom: calc(-1 * var(--space)); margin: 0 calc(-1 * var(--space)) calc(-1 * var(--space));
  padding: 12px var(--space); background: var(--surface); border-top: 1px solid var(--border);
}
@media (max-width: 480px), (max-height: 600px) {
  .banner { --space: min(var(--consent-space, var(--t-space, 20px)), 20px); }
  .banner .actions {
    position: sticky; bottom: calc(-1 * var(--space) - var(--safe, 0px));
    margin: 0 calc(-1 * var(--space)) calc(-1 * var(--space) - var(--safe, 0px));
    padding: 10px var(--space) calc(var(--space) + var(--safe, 0px)); background: var(--surface);
    border-top: 1px solid var(--border);
  }
  .banner .purposes { margin-bottom: 8px; }
  .purposes li { grid-template-columns: 8.5em 1fr; padding: 5px 0; }
}
@media (max-width: 360px) {
  .purposes li { display: block; }
  .colon { position: static; clip-path: none; }
}
@media (max-height: 480px) and (min-width: 480px) { .banner .secondary { flex: 1 1 110px; margin-block: 0; } }
h2, h3 { font-family: var(--title-font); font-weight: var(--title-weight); }
h2, .words p, .panel > p { text-align: var(--align); }
h2 { margin: 0 0 8px; font-size: var(--title-size); line-height: 1.25; letter-spacing: -.01em; text-wrap: balance; }
h3 { margin: 0; font-size: 1.0625em; }
.head span, section.category p, th { color: var(--muted); }
section.category { border-top: 1px solid var(--border); padding: 12px 0; }
.head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.switch { display: flex; align-items: center; justify-content: center; min-width: 52px; min-height: 44px; cursor: pointer; }
input {
  appearance: none; position: relative; width: 46px; height: 26px; margin: 0; cursor: pointer;
  border: 2px solid var(--text); border-radius: 13px; background: transparent;
}
input::before {
  content: ""; position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%; background: var(--text);
}
input:checked { background: var(--accent); border-color: var(--accent); }
input:checked::before { transform: translateX(20px); background: var(--accent-text); }
@media (forced-colors: active) { input::before { background: ButtonText; } input:checked::before { background: Highlight; } }
table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: .875em; overflow-wrap: anywhere; }
th, td { text-align: left; vertical-align: top; padding: 4px 8px 4px 0; }
@media (max-width: 560px) {
  thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  table, tbody, tr { display: block; }
  tr { padding: 8px 0; }
  tr + tr { border-top: 1px dashed var(--border); }
  td { padding: 0; }
  td:empty { display: none; }
  td { display: grid; grid-template-columns: 7.5em 1fr; gap: 8px; }
  td::before { content: attr(data-label); color: var(--muted); }
}
.floating {
  position: fixed; z-index: var(--z); inset: var(--consent-floating-inset, var(--t-floating-inset, auto auto var(--edge) var(--offset)));
  padding-inline: 16px; background: var(--surface); border-width: var(--border-width); border-color: var(--border); box-shadow: 0 2px 10px rgb(0 0 0 / .18);
}
@media (hover: hover) {
  .choice:hover { background: color-mix(in srgb, var(--accent) 86%, var(--text)); }
  .secondary:hover, .floating:hover { background: color-mix(in srgb, var(--accent) 14%, var(--surface)); }
}
@media (prefers-reduced-motion: no-preference) {
  .banner, .panel, .floating, .backdrop { animation: var(--duration) var(--easing) backwards; }
  .banner { animation-name: var(--consent-enter, var(--t-enter, consent-rise)); }
  .panel { animation-name: var(--consent-enter-panel, var(--t-enter-panel, consent-zoom)); }
  .backdrop, .floating { animation-name: consent-fade; }
  button, input, input::before { transition: background-color .15s, border-color .15s, transform .2s var(--easing); }
  button:active { transform: scale(.97); }
  /* Leaving is a short fade. Browsers without discrete transitions hide the layer at once. */
  .banner, .backdrop { transition: opacity .18s ease-in, translate .18s ease-in, display .18s allow-discrete; }
  .banner[hidden], .backdrop[hidden] { opacity: 0; pointer-events: none; }
  .banner[hidden] { translate: 0 8px; }
}
@keyframes consent-fade { from { opacity: 0; } }
@keyframes consent-rise { from { opacity: 0; transform: translateY(24px); } }
@keyframes consent-zoom { from { opacity: 0; transform: scale(.94); } }
`;
