import { Registry } from "./core/registry.js";
import { DEFAULT_KEY } from "./core/record.js";
import type { Declaration, Kind } from "./core/types.js";

/** A cookie or storage entry found by the browser. Its value is never read. */
export interface Found {
  name: string;
  kind: Kind;
  domain?: string;
  httpOnly?: boolean;
  /** Seen on a page where consent had been given. Without it, the entry was there before any choice. */
  accepted?: boolean;
}

/** A found entry with what the registry knows about it. */
export interface Item extends Omit<Found, "accepted"> {
  category: string;
  vendor?: string;
  source: "declared" | "signature" | "unknown";
  pattern?: string;
  purpose?: Declaration["purpose"];
  suggestion?: string;
  listed: boolean;
  requiresConsent: boolean;
}

/** An unknown entry waiting for a human. */
export interface Review {
  name: string;
  kind: Kind;
  domain?: string;
  suggestion?: string;
}

/** Content of the JSON file shared by the site and the scanner. */
export interface RegistryFile {
  registry: Declaration[];
  toReview?: Review[];
}

/** Compares what a page left behind with the declarations. */
export function analyze(found: Found[], declarations: Declaration[], options: { storageKey?: string } = {}) {
  const registry = new Registry(declarations, options.storageKey ?? DEFAULT_KEY);
  const seen = new Set<string>();
  const early = new Set(found.filter((f) => !f.accepted).map((f) => `${f.kind}|${f.name}`));
  const items: Item[] = [];
  for (const { accepted: _, ...f } of found) {
    const key = `${f.kind}|${f.name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const c = registry.classify(f.name, f.kind);
    const suggestion =
      c.source === "unknown" ? (c.suggestion?.category ?? (f.domain ? registry.byHost(f.domain.replace(/^\./, ""))?.category : undefined)) : undefined;
    items.push({
      ...f,
      category: c.category,
      vendor: c.vendor,
      source: c.source,
      pattern: c.pattern,
      purpose: c.purpose,
      ...(suggestion && { suggestion }),
      listed: c.source === "declared",
      requiresConsent: c.source !== "unknown" && !c.exempt,
    });
  }
  return {
    items,
    unlisted: items.filter((i) => !i.listed),
    violations: items.filter((i) => i.requiresConsent && early.has(`${i.kind}|${i.name}`)),
  };
}

/** 1 when something is unlisted or came before consent, so that a CI job fails. */
export const exitCode = (unlisted: unknown[], violations: unknown[]): 0 | 1 => (unlisted.length || violations.length ? 1 : 0);

/** Recognised entries go to `registry`; unknown ones only ever to `toReview`. */
export function merge(file: RegistryFile, report: ReturnType<typeof analyze>): Required<RegistryFile> {
  const registry = file.registry.map((d) => ({ ...d }));
  const added = new Map<string, Declaration>();
  const review = new Map((file.toReview ?? []).map((r) => [`${r.kind}|${r.name}`, r]));
  for (const item of report.items) {
    const key = `${item.kind}|${item.name}`;
    if (item.source !== "unknown") review.delete(key);
    else review.set(key, { name: item.name, kind: item.kind, ...(item.domain && { domain: item.domain }), ...(item.suggestion && { suggestion: item.suggestion }) });
    if (item.source !== "signature") continue;
    const pattern = item.pattern!;
    const existing = added.get(pattern);
    if (existing) {
      const kinds = ([] as Kind[]).concat(existing.kind ?? "cookie");
      if (!kinds.includes(item.kind)) existing.kind = [...kinds, item.kind];
      continue;
    }
    const declaration: Declaration = {
      name: pattern,
      ...(item.kind !== "cookie" && { kind: item.kind }),
      category: item.category as Declaration["category"],
      ...(item.vendor && { vendor: item.vendor }),
      ...(item.purpose && { purpose: item.purpose }),
    };
    added.set(pattern, declaration);
    registry.push(declaration);
  }
  return { registry, toReview: [...review.values()] };
}
