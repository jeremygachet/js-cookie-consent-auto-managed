import { signatures } from "../signatures.js";
import { hostMatches, nameMatches } from "./match.js";
import type { Category, Declaration, Kind, Lang, Source, Suggestion } from "./types.js";

export interface Classification {
  category: Category;
  vendor?: string;
  purpose?: string | Record<Lang, string>;
  duration?: string | Record<Lang, string>;
  exempt: boolean;
  source: Source;
  pattern?: string;
}

const CATEGORIES = ["necessary", "functional", "analytics", "marketing"];

export const kindsOf = (d: Declaration): Kind[] => (d.kind ? ([] as Kind[]).concat(d.kind) : ["cookie"]);

/** Exact patterns beat wildcard ones; among wildcards the most literal wins. */
const specificity = (pattern: string) => (pattern.includes("*") ? pattern.replace(/\*/g, "").length : 1e6);

const signatureRules = signatures.flatMap((s) =>
  s.patterns.map((pattern) => ({ pattern, signature: s, kinds: s.kinds ?? (["cookie"] as Kind[]) })),
);

export class Registry {
  readonly declarations: Declaration[] = [];
  readonly own: Declaration;

  constructor(declarations: Declaration[], storageKey: string) {
    this.own = {
      name: storageKey,
      kind: ["cookie", "local", "session"],
      category: "necessary",
      vendor: "Consentinel",
      purpose: { fr: "Mémorise votre choix sur les cookies", en: "Remembers your cookie choice" },
    };
    this.add(declarations);
  }

  add(declarations: Declaration[]): void {
    for (const d of declarations) {
      if (!d || typeof d.name !== "string" || !CATEGORIES.includes(d.category)) {
        console.warn(`[consentinel] ignored declaration "${d?.name}": category must be one of ${CATEGORIES.join(", ")}.`);
        continue;
      }
      if (d.exempt && d.category === "marketing") {
        console.warn(`[consentinel] "${d.name}": marketing always needs consent, "exempt" is ignored.`);
      }
      this.declarations.push(d);
    }
  }

  classify(name: string, kind: Kind): Classification {
    if (name === this.own.name) return fromDeclaration(this.own);
    let best: Declaration | undefined;
    for (const d of this.declarations) {
      if (kindsOf(d).includes(kind) && nameMatches(d.name, name) && (!best || specificity(d.name) > specificity(best.name))) best = d;
    }
    if (best) return fromDeclaration(best);
    let rule: (typeof signatureRules)[number] | undefined;
    for (const r of signatureRules) {
      if (r.kinds.includes(kind) && nameMatches(r.pattern, name) && (!rule || specificity(r.pattern) > specificity(rule.pattern))) rule = r;
    }
    if (rule) {
      const s = rule.signature;
      return { category: s.category, vendor: s.vendor, purpose: s.purpose, exempt: s.category === "necessary", source: "signature", pattern: rule.pattern };
    }
    return { category: "unclassified", exempt: false, source: "unknown" };
  }

  /** What a third-party host belongs to, if a declaration or signature says so. */
  byHost(host: string): Classification | undefined {
    const declared = this.declarations.find((d) => d.hosts?.some((h) => hostMatches(host, h)));
    if (declared) return fromDeclaration(declared);
    const s = signatures.find((sig) => sig.hosts.some((h) => hostMatches(host, h)));
    return s && { category: s.category, vendor: s.vendor, purpose: s.purpose, exempt: s.category === "necessary", source: "signature" };
  }
}

export function fromDeclaration(d: Declaration): Classification {
  return {
    category: d.category,
    vendor: d.vendor,
    purpose: d.purpose,
    duration: d.duration,
    exempt: d.category === "necessary" || (d.exempt === true && d.category !== "marketing"),
    source: "declared",
    pattern: d.name,
  };
}

const hints: [RegExp, Suggestion["category"], string, string][] = [
  [/(^|[_.-])(ads?|pixel|campaign|utm|click|retarget\w*|affiliate)([_.-]|$)|track/i, "marketing", "Publicité ou suivi de campagne", "Advertising or campaign tracking"],
  [/analytic|stats?([_.-]|$)|visit|metric|(^|[_.-])(ga|pk)([_.-]|$)/i, "analytics", "Mesure d’audience", "Audience measurement"],
  [/lang|locale|theme|pref|currency|timezone|dismiss/i, "functional", "Préférence d’affichage", "Display preference"],
  [/sess|csrf|xsrf|auth|token|cart|basket|(^|[_.-])sid([_.-]|$)/i, "necessary", "Session, sécurité ou panier", "Session, security or basket"],
];

/** A hint for the developer. It never changes how an entry is treated. */
export function suggest(name: string): Suggestion | undefined {
  const hit = hints.find(([re]) => re.test(name));
  return hit && { category: hit[1], purpose: { fr: hit[2], en: hit[3] } };
}
