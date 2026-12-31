import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join, normalize } from "node:path";
import { chromium, firefox, webkit, type BrowserType } from "playwright";
import { consentMiddleware } from "../dist/server.js";

const engines: Record<string, BrowserType> = { chromium, firefox, webkit };
/** The browser under test: `BROWSER=firefox npm run test:e2e`. Chromium by default. */
export const engine = engines[process.env.BROWSER || "chromium"]!;

const root = join(import.meta.dirname, "..");
const types: Record<string, string> = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html; charset=utf-8" };

const registry = `[
  { name: "app_session", category: "necessary" },
  { name: "_ga", category: "analytics", vendor: "Google Analytics" },
  { name: "remote_id", category: "marketing", vendor: "Remote", hosts: ["localhost"] },
]`;

const app = `
window.violations = [];
document.addEventListener("securitypolicyviolation", (e) => window.violations.push(e.violatedDirective));
window.natives = {
  cookie: Object.getOwnPropertyDescriptor(Document.prototype, "cookie").set,
  setItem: Storage.prototype.setItem,
  setAttribute: Element.prototype.setAttribute,
  cookieStoreSet: window.cookieStore?.set,
};
window.registry = ${registry};
window.consent = CookieConsent.createCookieConsent({
  registry,
  endpoint: "/consents",
  banner: { privacyUrl: "/privacy", template: new URLSearchParams(location.search).get("template") ?? "card" },
}).start();
`;

const thirdParty = `
window.remoteRan = true;
`;

export interface Fixture {
  url: string;
  requests: string[];
  /** Bodies received by the endpoint of the site. */
  records: string[];
  server: Server;
}

export async function startFixture(): Promise<Fixture> {
  const requests: string[] = [];
  const records: string[] = [];
  const filter = consentMiddleware({ registry: [{ name: "app_session", category: "necessary" }] });
  const server = createServer((req, res) => {
    const { pathname, searchParams } = new URL(req.url!, "http://x");
    requests.push(pathname);
    const { port } = server.address() as AddressInfo;
    const remote = `http://localhost:${port}`;
    const send = (type: string, body: string | Buffer) => {
      res.setHeader("Content-Type", type);
      res.end(body);
    };

    if (pathname === "/") {
      const lang = searchParams.get("lang") ?? "en";
      res.setHeader("Set-Cookie", ["app_session=1; Path=/; HttpOnly", "server_extra=1; Path=/"]);
      res.setHeader(
        "Content-Security-Policy",
        `default-src 'none'; script-src 'self' 'nonce-n0nce' ${remote}; style-src 'self'; img-src 'self' ${remote}; connect-src 'self'`,
      );
      return send(types[".html"]!, `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>Fixture</title>
<script src="/dist/cookie-consent.iife.js"></script><script src="/app.js"></script></head>
<body><main><h1>Fixture</h1><button type="button" data-consent-open>Preferences</button></main>
<script type="text/plain" data-consent="analytics" data-consent-vendor="Google Analytics" data-src="/first.js"></script>
<script type="text/plain" data-consent="analytics" data-consent-vendor="Google Analytics" nonce="n0nce">window.order.push("inline")</script>
<script src="/remote-loader.js"></script></body></html>`);
    }
    if (pathname === "/consents") {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      return void req.on("end", () => {
        records.push(body);
        res.statusCode = 204;
        res.end();
      });
    }
    if (pathname === "/app.js") return send(types[".js"]!, app);
    if (pathname === "/first.js") return send(types[".js"]!, `window.order = ["external"]; document.cookie = "_ga=1; path=/";`);
    // A tag manager adding a third-party script from another host.
    if (pathname === "/remote-loader.js") {
      return send(types[".js"]!, `const s = document.createElement("script"); s.src = "${remote}/remote.js"; document.body.append(s);`);
    }
    if (pathname === "/remote.js") return send(types[".js"]!, thirdParty);
    if (pathname === "/server-side") {
      return filter(req, res, () => {
        res.setHeader("Set-Cookie", ["app_session=1; HttpOnly", "tracking=1; HttpOnly"]);
        send("text/plain", "ok");
      });
    }
    const file = normalize(join(root, pathname.endsWith("/") ? pathname + "index.html" : pathname));
    if (/^\/(dist|examples)\//.test(pathname) && file.startsWith(root)) {
      try {
        return send(types[extname(file)] ?? "application/octet-stream", readFileSync(file));
      } catch {
        /* 404 below */
      }
    }
    res.statusCode = 404;
    res.end();
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, requests, records, server };
}
