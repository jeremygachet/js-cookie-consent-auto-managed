import { signatures } from "../signatures.js";
import { hostMatches, nameMatches } from "./match.js";
import { CATEGORIES, DEFAULT_MAX_AGE_DAYS, outboxKey } from "./record.js";
import type { Category, Declaration, Kind, Lang, LocalizedText, Source, Suggestion } from "./types.js";

/** What is known about a name. */
export interface Classification {
  category: Category;
  vendor?: string;
  purpose?: LocalizedText;
  duration?: LocalizedText;
  exempt: boolean;
  source: Source;
  pattern?: string;
  /** A hint for the developer, on unknown entries only. */
  suggestion?: Suggestion;
}

const OWN_PURPOSE: Record<Lang, string> = {
  en: "Remembers your cookie choices",
  fr: "Mémorise vos choix sur les cookies",
  de: "Speichert Ihre Cookie-Auswahl",
  es: "Recuerda sus preferencias de cookies",
  it: "Ricorda le tue scelte sui cookie",
};

/** A number of days in words, in each language. */
function days(count: number): Record<Lang, string> {
  const write = (lang: Lang) => new Intl.NumberFormat(lang, { style: "unit", unit: "day", unitDisplay: "long" }).format(count);
  return { en: write("en"), fr: write("fr"), de: write("de"), es: write("es"), it: write("it") };
}

/** Classifications remembered at most. Names come from anywhere, on a server from the visitors: the memory is bounded. */
const MAX_REMEMBERED = 500;

/** Where a declared entry lives: cookies unless told otherwise. */
export const kindsOf = (d: Declaration): Kind[] => (d.kind ? ([] as Kind[]).concat(d.kind) : ["cookie"]);

/** Exact patterns beat wildcard ones; among wildcards the most literal wins. */
const specificity = (pattern: string) => (pattern.includes("*") ? pattern.replace(/\*/g, "").length : 1e6);

const signatureRules = signatures.flatMap((s) =>
  s.patterns.map((pattern) => ({ pattern, signature: s, kinds: s.kinds ?? (["cookie"] as Kind[]) })),
);

/** Knows what each name is: the declarations of the site first, then the signatures, else unclassified. */
export class Registry {
  readonly declarations: Declaration[] = [];
  readonly own: Declaration;
  private readonly remembered = new Map<string, Classification>();

  /**
   * @param storageKey - Name of the record of the module, which is always necessary.
   * @param maxAgeDays - How long that record lasts, shown to the visitor.
   */
  constructor(declarations: Declaration[], storageKey: string, maxAgeDays = DEFAULT_MAX_AGE_DAYS) {
    this.own = {
      name: storageKey,
      kind: ["cookie", "local", "session"],
      category: "necessary",
      purpose: OWN_PURPOSE,
      duration: days(maxAgeDays),
    };
    this.add(declarations);
  }

  /** Adds declarations. Invalid ones are reported on the console and skipped or corrected. */
  add(declarations: Declaration[]): void {
    this.remembered.clear();
    for (const d of declarations) {
      if (!d || typeof d.name !== "string" || !CATEGORIES.includes(d.category)) {
        console.warn(`[cookie-consent] ignored declaration "${d?.name}": category must be one of ${CATEGORIES.join(", ")}.`);
        continue;
      }
      if (d.exempt && d.category === "marketing") {
        console.warn(`[cookie-consent] "${d.name}": marketing always needs consent, "exempt" is ignored.`);
      }
      if (d.category === "necessary" && /^\*+$/.test(d.name)) {
        console.warn(`[cookie-consent] ignored declaration "${d.name}": a pattern that matches everything cannot be necessary.`);
        continue;
      }
      // The site may describe the entry of the module itself, but not change what it is.
      if (d.name === this.own.name) {
        Object.assign(this.own, { vendor: d.vendor, purpose: d.purpose ?? this.own.purpose, duration: d.duration ?? this.own.duration });
        continue;
      }
      this.declarations.push(d);
    }
  }

  /** Whether this name belongs to the module itself. */
  isOwn(name: string): boolean {
    return name === this.own.name || name === outboxKey(this.own.name);
  }

  /** Classifies a name. The most specific pattern wins. The answer is shared between calls: do not change it. */
  classify(name: string, kind: Kind): Classification {
    const key = `${kind}|${name}`;
    let known = this.remembered.get(key);
    if (!known) {
      if (this.remembered.size >= MAX_REMEMBERED) this.remembered.clear();
      this.remembered.set(key, (known = this.find(name, kind)));
    }
    return known;
  }

  private find(name: string, kind: Kind): Classification {
    if (this.isOwn(name)) return fromDeclaration(this.own);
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
      // A name proves nothing: only the site can say that an entry is necessary.
      if (s.category === "necessary") {
        return { category: "unclassified", vendor: s.vendor, exempt: false, source: "unknown", suggestion: { category: "necessary", purpose: s.purpose } };
      }
      return { category: s.category, vendor: s.vendor, purpose: s.purpose, exempt: false, source: "signature", pattern: rule.pattern };
    }
    return { category: "unclassified", exempt: false, source: "unknown", suggestion: suggest(name) };
  }

  /** What a third-party host belongs to, if a declaration or signature says so. */
  byHost(host: string): Classification | undefined {
    const declared = this.declarations.find((d) => d.hosts?.some((h) => hostMatches(host, h)));
    if (declared) return fromDeclaration(declared);
    // Loading a payment or security script is not a write on the device: only its cookies need a declaration.
    const s = signatures.find((sig) => sig.category !== "necessary" && sig.hosts.some((h) => hostMatches(host, h)));
    return s && { category: s.category, vendor: s.vendor, purpose: s.purpose, exempt: false, source: "signature" };
  }
}

/** Classification of an entry the site has declared. */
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

const hints: [RegExp, Suggestion["category"], Record<Lang, string>][] = [
  [
    /(^|[_.-])(ads?|pixel|campaign|utm|click|retarget\w*|affiliate)([_.-]|$)|track/i,
    "marketing",
    {
      en: "Advertising or campaign tracking",
      fr: "Publicité ou suivi de campagne",
      de: "Werbung oder Kampagnen-Tracking",
      es: "Publicidad o seguimiento de campañas",
      it: "Pubblicità o monitoraggio delle campagne",
    },
  ],
  [
    /analytic|stats?([_.-]|$)|visit|metric|(^|[_.-])(ga|pk)([_.-]|$)/i,
    "analytics",
    {
      en: "Audience measurement",
      fr: "Mesure d’audience",
      de: "Reichweitenmessung",
      es: "Medición de audiencia",
      it: "Misurazione del pubblico",
    },
  ],
  [
    /lang|locale|theme|pref|currency|timezone|dismiss/i,
    "functional",
    {
      en: "Display preference",
      fr: "Préférence d’affichage",
      de: "Anzeigeeinstellung",
      es: "Preferencia de visualización",
      it: "Preferenza di visualizzazione",
    },
  ],
  [
    /sess|csrf|xsrf|auth|token|cart|basket|(^|[_.-])sid([_.-]|$)/i,
    "necessary",
    {
      en: "Session, security or basket",
      fr: "Session, sécurité ou panier",
      de: "Sitzung, Sicherheit oder Warenkorb",
      es: "Sesión, seguridad o cesta",
      it: "Sessione, sicurezza o carrello",
    },
  ],
];

/** A hint for the developer. It never changes how an entry is treated. */
export function suggest(name: string): Suggestion | undefined {
  const hit = hints.find(([pattern]) => pattern.test(name));
  return hit && { category: hit[1], purpose: hit[2] };
}
