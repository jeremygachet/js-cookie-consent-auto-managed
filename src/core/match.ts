const cache = new Map<string, RegExp>();

/** Exact name match, where `*` stands for any run of characters. */
export function nameMatches(pattern: string, name: string): boolean {
  if (!pattern.includes("*")) return pattern === name;
  let re = cache.get(pattern);
  if (!re) {
    const body = pattern.split("*").map((p) => p.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*");
    cache.set(pattern, (re = new RegExp(`^${body}$`)));
  }
  return re.test(name);
}

/** Domain-suffix match: `a.example.com` matches `example.com`, `notexample.com` does not. */
export function hostMatches(host: string, domain: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, "");
  const d = domain.toLowerCase().replace(/^\*?\./, "").replace(/\.$/, "");
  return d !== "" && (h === d || h.endsWith("." + d));
}
