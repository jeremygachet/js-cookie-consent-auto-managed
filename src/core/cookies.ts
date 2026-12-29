/** What matters in a cookie being written. The value is not kept. */
export interface CookieWrite {
  name: string;
  deletion: boolean;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/**
 * Reads an `Expires` date the way browsers do (RFC 6265, 5.1.1). They ignore anything else, such as `0`, and then keep
 * the cookie for the session: reading it as a past date would let that cookie through as a deletion.
 */
export function parseCookieDate(value: string): number | undefined {
  const time = /(\d{1,2}):(\d{1,2}):(\d{1,2})/.exec(value);
  const month = /(?:^|[^a-z])(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.exec(value);
  const [day, year] = value.replace(/\d{1,2}:\d{1,2}:\d{1,2}/, " ").match(/\d+/g) ?? [];
  if (!time || !month || !day || !year) return undefined;
  const [hours, minutes, seconds] = time.slice(1).map(Number) as [number, number, number];
  const fullYear = Number(year) + (year.length > 2 ? 0 : Number(year) < 70 ? 2000 : 1900);
  if (Number(day) < 1 || Number(day) > 31 || fullYear < 1601 || hours > 23 || minutes > 59 || seconds > 59) return undefined;
  return Date.UTC(fullYear, MONTHS.indexOf(month[1]!.toLowerCase()), Number(day), hours, minutes, seconds);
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
    else if (key === "expires") expires = parseCookieDate(value) ?? expires;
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
  // Browsers require it for these prefixes, and refuse it on plain HTTP for any other name.
  const secure = /^__(secure|host)-/i.test(name) ? "; Secure" : "";
  for (const domain of domains) {
    for (const path of paths) {
      write(`${name}=; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=${path}${domain && `; domain=${domain}`}${secure}`);
    }
  }
}
