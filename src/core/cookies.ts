/** What matters in a cookie being written. The value is not kept. */
export interface CookieWrite {
  name: string;
  deletion: boolean;
}

/** Reads the name and whether this write removes the cookie. The value is never returned. */
export function parseCookieWrite(input: string, now: number): CookieWrite {
  const [pair = "", ...attributes] = String(input).split(";");
  const eq = pair.indexOf("=");
  const name = eq < 0 ? "" : pair.slice(0, eq).trim();
  let maxAge: number | undefined;
  let expires: number | undefined;
  for (const a of attributes) {
    const [k = "", ...v] = a.split("=");
    const key = k.trim().toLowerCase();
    const value = v.join("=").trim();
    if (key === "max-age" && /^-?\d+$/.test(value)) maxAge = Number(value);
    else if (key === "expires") expires = Date.parse(value);
  }
  const deletion = maxAge !== undefined ? maxAge <= 0 : expires !== undefined && expires <= now;
  return { name, deletion };
}

/** Names found in a `Cookie` header or in `document.cookie`. */
export function cookieNames(header: string): string[] {
  const names: string[] = [];
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    const name = eq < 0 ? "" : part.slice(0, eq).trim();
    if (name) names.push(name);
  }
  return names;
}

/** Every domain and path a cookie visible on this page may have been set with. */
export function deletionTargets(hostname: string, pathname: string): { domains: string[]; paths: string[] } {
  const domains = [""];
  const labels = hostname.split(".");
  if (labels.length > 1 && !/^[\d.]+$/.test(hostname) && !hostname.includes(":")) {
    for (let i = 0; i < labels.length - 1; i++) domains.push("." + labels.slice(i).join("."));
  }
  const paths = ["/"];
  const segments = pathname.split("/").filter(Boolean);
  let current = "";
  segments.forEach((segment, i) => {
    current += "/" + segment;
    paths.push(current);
    if (i < segments.length - 1 || pathname.endsWith("/")) paths.push(current + "/");
  });
  return { domains, paths };
}

/** Attributes of the cookie that holds the choice. */
export const cookieAttributes = (maxAge: number, secure: boolean): string =>
  `; max-age=${maxAge}; path=/; SameSite=Lax${secure ? "; Secure" : ""}`;

/** Expires a cookie on every domain and path it may live on. `write` must be the native setter. */
export function deleteCookie(name: string, write: (cookie: string) => void, hostname: string, pathname: string): void {
  const { domains, paths } = deletionTargets(hostname, pathname);
  const secure = name.startsWith("__") ? "; Secure" : "";
  for (const domain of domains) {
    for (const path of paths) {
      write(`${name}=; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=${path}${domain && `; domain=${domain}`}${secure}`);
    }
  }
}
