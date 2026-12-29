// Loaded in <head>, before anything that may write a cookie.
const consent = CookieConsent.createConsent({
  registry: [
    { name: "_ga", category: "analytics", vendor: "Google Analytics", purpose: "Audience measurement", duration: "13 months" },
    { name: "theme", kind: "local", category: "functional", exempt: true, purpose: "Display preference" },
  ],
}).start();

addEventListener("DOMContentLoaded", () => {
  CookieConsent.mountBanner(consent, { floatingButton: true, privacyUrl: "#privacy" });
  const out = document.getElementById("out");
  consent.subscribe((state) => {
    out.textContent = state.entries.map((e) => `${e.blocked ? "blocked" : "allowed"}  ${e.kind}  ${e.name}  (${e.category})`).join("\n");
  });
  document.getElementById("write").addEventListener("click", () => {
    document.cookie = "_ga=demo; path=/";
    document.cookie = "never_declared=demo; path=/";
    localStorage.setItem("theme", "dark");
  });
});
