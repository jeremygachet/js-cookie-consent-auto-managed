// Loaded in <head>, before anything that may write a cookie.
const { createCookieConsent, TEMPLATES, texts } = CookieConsent;
const settings = new URLSearchParams(location.search);

const consent = createCookieConsent({
  registry: [
    { name: "_ga", category: "analytics", vendor: "Google Analytics", purpose: "Audience measurement", duration: "13 months" },
    { name: "chat_*", category: "functional", vendor: "Chat Inc.", purpose: "Keeps your conversation", duration: "6 months" },
    { name: "ad_id", category: "marketing", vendor: "Ads Inc.", purpose: "Personalised ads", duration: "3 months" },
    { name: "theme", kind: "local", category: "functional", exempt: true, purpose: "Display preference" },
  ],
  banner: { template: settings.get("template") ?? "card", lang: settings.get("lang") ?? "en", privacyUrl: "#privacy" },
}).start();

addEventListener("DOMContentLoaded", () => {
  const controls = document.getElementById("controls");
  const out = document.getElementById("out");
  const { template, lang } = controls.elements;
  template.append(...TEMPLATES.map((name) => new Option(name)));
  lang.append(...Object.keys(texts).map((code) => new Option(code)));
  template.value = settings.get("template") ?? "card";
  lang.value = settings.get("lang") ?? "en";

  // Template and language are read once, so changing them reloads the page.
  controls.addEventListener("change", ({ target }) => {
    if (target !== template && target !== lang) return;
    settings.set(target.name, target.value);
    location.search = settings;
  });
  // Variables apply at once: this is all a site has to do to restyle the banner.
  const root = document.documentElement.style;
  controls.addEventListener("input", ({ target }) => {
    if (target.name === "accent") root.setProperty("--consent-accent", target.value);
    if (target.name === "radius") root.setProperty("--consent-radius", `${target.value}px`);
    if (target.name === "opacity") root.setProperty("--consent-opacity", `${target.value}%`);
  });
  controls.addEventListener("reset", () => {
    for (const name of ["accent", "radius", "opacity"]) root.removeProperty(`--consent-${name}`);
  });

  consent.subscribe((state) => {
    out.textContent = state.entries.map((e) => `${e.blocked ? "blocked" : "allowed"}  ${e.kind}  ${e.name}  (${e.category})`).join("\n");
  });
  document.getElementById("write").addEventListener("click", () => {
    document.cookie = "_ga=demo; path=/";
    document.cookie = "never_declared=demo; path=/";
    localStorage.setItem("theme", "dark");
  });
  document.getElementById("forget").addEventListener("click", () => {
    localStorage.removeItem("cookie-consent");
    location.reload();
  });
});
