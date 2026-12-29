export const css = `
:host { all: initial; }
@media print { :host { display: none; } }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
.surface, .floating {
  --bg: var(--consentinel-bg, #ffffff);
  --fg: var(--consentinel-fg, #1a1a1a);
  --accent: var(--consentinel-accent, #1f2a44);
  --accent-fg: var(--consentinel-accent-fg, #ffffff);
  --border: var(--consentinel-border, #767676);
  --radius: var(--consentinel-radius, 8px);
  font: 15px/1.5 var(--consentinel-font, system-ui, sans-serif);
  color: var(--fg);
}
.banner {
  position: fixed; z-index: var(--consentinel-z, 2147483000); left: 16px; right: 16px; bottom: 16px;
  max-width: 640px; max-height: 80vh; overflow: auto; margin: 0 auto; padding: 20px;
  background: var(--bg); border: 1px solid var(--border); border-radius: var(--radius);
  box-shadow: 0 8px 32px rgba(0, 0, 0, .25);
}
p { margin: 0 0 12px; }
.purposes { margin: 0; padding-left: 20px; }
a { color: inherit; text-decoration: underline; }
.actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
button {
  font: inherit; font-weight: 600; min-height: 44px; min-width: 44px; padding: 8px 16px;
  border-radius: var(--radius); border: 2px solid var(--accent); cursor: pointer;
  background: var(--bg); color: var(--fg);
}
.choice { flex: 1 1 160px; background: var(--accent); color: var(--accent-fg); }
.secondary { flex: 1 1 100%; }
:focus-visible { outline: 3px solid var(--fg); outline-offset: 2px; }
.backdrop {
  position: fixed; inset: 0; z-index: var(--consentinel-z, 2147483000); display: flex;
  align-items: center; justify-content: center; padding: 12px; background: rgba(0, 0, 0, .55);
}
.panel {
  width: 100%; max-width: 720px; max-height: 100%; overflow: auto; padding: 20px;
  background: var(--bg); border-radius: var(--radius);
}
h2 { margin: 0 0 8px; font-size: 1.25em; }
h3 { margin: 0; font-size: 1em; }
section.category { border-top: 1px solid var(--border); padding: 12px 0; }
.head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.switch { display: flex; align-items: center; justify-content: center; min-width: 44px; min-height: 44px; cursor: pointer; }
input { width: 24px; height: 24px; margin: 0; accent-color: var(--accent); cursor: pointer; }
table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: .875em; overflow-wrap: anywhere; }
th, td { text-align: left; vertical-align: top; padding: 4px 8px 4px 0; }
.floating {
  position: fixed; z-index: var(--consentinel-z, 2147483000); left: 16px; bottom: 16px; background: var(--bg);
}
@media (prefers-reduced-motion: no-preference) {
  .banner { animation: rise .2s ease-out; }
  @keyframes rise { from { transform: translateY(12px); opacity: 0; } }
}
`;
