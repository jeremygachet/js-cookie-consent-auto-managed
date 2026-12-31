/** Built-in languages. */
export type Lang = "en" | "fr" | "de" | "es" | "it";
/** One text for every language, or one per language. English is used when a language is missing. */
export type LocalizedText = string | ({ en: string } & Partial<Record<Lang, string>>);
/** Where an entry lives: a cookie, `localStorage` or `sessionStorage`. */
export type Kind = "cookie" | "local" | "session";
/** What an entry is for. `unclassified` means that nobody has identified it: it is always refused. */
export type Category = "necessary" | "functional" | "analytics" | "marketing" | "unclassified";
/** The categories a visitor can accept or refuse. */
export type ConsentCategory = "functional" | "analytics" | "marketing";

/** What the site says about one of its cookies or storage entries. It wins over the built-in signatures. */
export interface Declaration {
  /** Exact name, or with `*` wildcards. */
  name: string;
  /** Default: "cookie". */
  kind?: Kind | Kind[];
  /** Only the site can use `"necessary"`: the module never decides it by itself. */
  category: Exclude<Category, "unclassified">;
  /** Who sets it. Leave it out for your own entries. Consent is asked per category and vendor. */
  vendor?: string;
  /** What it is for, shown to the visitor. */
  purpose?: LocalizedText;
  /** How long it lasts, shown to the visitor. */
  duration?: LocalizedText;
  /** Allows a functional or analytics entry without consent. Only for a use that the law exempts; ignored for marketing. */
  exempt?: boolean;
  /** Hosts of the vendor, matched by domain suffix. `autoBlock` holds their scripts, iframes and images. */
  hosts?: string[];
}

/** A vendor the module recognises by the names it uses. */
export interface Signature {
  /** Exact names, or with `*` wildcards. */
  patterns: string[];
  /** Default: cookies only. */
  kinds?: Kind[];
  /** Hosts of the vendor, matched by domain suffix. */
  hosts: string[];
  /** Usual category. `necessary` is only suggested to the site. */
  category: Exclude<Category, "unclassified">;
  /** Name shown to the visitor. */
  vendor: string;
  /** What it is for, in every built-in language. */
  purpose: Record<Lang, string>;
}

/** How a name got its category. */
export type Source = "declared" | "signature" | "unknown";

/** A guess about an unknown name, for the developer. It never changes how the entry is treated. */
export interface Suggestion {
  /** The category the name or the host hints at. */
  category: Exclude<Category, "unclassified">;
  /** The matching purpose, in every built-in language. */
  purpose: Record<Lang, string>;
}

/** One line of the list of cookies: declared by the site, or seen on the page. */
export interface Entry {
  /** Cookie or storage name (a pattern for declarations not yet seen), or a host for a held resource. */
  readonly name: string;
  /** Where it lives. `resource` is a script, iframe or image from a known third party. */
  readonly kind: Kind | "resource";
  /** Its category, `unclassified` when unknown. */
  readonly category: Category;
  /** Who sets it. */
  readonly vendor?: string;
  /** What it is for. */
  readonly purpose?: LocalizedText;
  /** How long it lasts. */
  readonly duration?: LocalizedText;
  /** True when it needs no consent. */
  readonly exempt: boolean;
  /** How it got its category. */
  readonly source: Source;
  /** The declaration or signature pattern that matched. */
  readonly pattern?: string;
  /** True once the name was actually seen on the page. */
  readonly observed: boolean;
  /** True while the module refuses it. */
  readonly blocked: boolean;
  /** A hint for unknown names. See {@link Suggestion}. */
  readonly suggestion?: Suggestion;
}

/** The answer of the visitor for each category that was offered. */
export type Choices = Partial<Record<ConsentCategory, boolean>>;

/** A choice, as it is stored and sent to your endpoint. */
export interface ConsentRecord {
  /** Version of this format. */
  v: 1;
  /** When the choice was made, in milliseconds since 1970. */
  at: number;
  /** The answer for each category. */
  choices: Choices;
  /** `category:vendor` pairs shown when the choice was made. */
  covered: string[];
  /** Policy revision in force. Absent means 1. */
  revision?: number;
  /** Random identifier of this decision, for the proof of consent. It identifies a choice, not a person. */
  id?: string;
  /** What the visitor was shown: its language, and the SHA-256 of its text. Present when `id` is. See `notices()`. */
  notice?: { lang: string; hash: string };
}

/** A storage of your own for the record. It must be synchronous. */
export interface StorageAdapter {
  /** Returns the record as it was given to `set`, or `null`. */
  get(): string | null;
  /** Saves the record. */
  set(value: string): void;
  /** Deletes the record. */
  remove(): void;
}

/** An immutable picture of the consent. A new one is made on every change. */
export interface ConsentState {
  /** `decided` once a valid choice exists. */
  readonly status: "undecided" | "decided";
  /** The choices in force. Empty while undecided. */
  readonly choices: Readonly<Choices>;
  /** Everything declared, plus everything seen on the page. */
  readonly entries: readonly Entry[];
  /** True when the visitor must be asked: no choice yet, or something new since. */
  readonly needsPrompt: boolean;
  /** True while the preferences panel is open. */
  readonly open: boolean;
}

/** Where and how to send choices so that the site can record them. */
export interface EndpointOptions {
  /** URL that receives the record as JSON. */
  url: string;
  /** Default: `"POST"`. */
  method?: "POST" | "PUT" | "PATCH";
  /** Extra headers, for example a CSRF token. */
  headers?: Record<string, string>;
  /** Default: `"same-origin"`. */
  credentials?: RequestCredentials;
  /** Changes the JSON body before it is sent. */
  transform?: (record: ConsentRecord) => unknown;
}

/** Options of `createConsent`. */
export interface ConsentOptions {
  /** The cookies and storage entries of your site. */
  registry?: Declaration[];
  /** Where the choice is kept. Default: `"local"`. Use `"cookie"` when the server must read it. */
  storage?: "local" | "cookie" | StorageAdapter;
  /** Name of the stored record. Default: `"cookie-consent"`. */
  storageKey?: string;
  /** Days before asking again. Default: 182, the six months the CNIL recommends. */
  maxAgeDays?: number;
  /** Increase it when your purposes change: every visitor is asked again. Default: 1. */
  revision?: number;
  /** Sends each choice to your server, so that you can keep the proof of consent. */
  endpoint?: string | EndpointOptions;
  /** `"observe"` detects and reports without blocking or deleting anything. Default: `"enforce"`. */
  mode?: "enforce" | "observe";
  /** Holds scripts, iframes and images that JavaScript points at a known third party. Default: `true`. */
  autoBlock?: boolean;
  /** Reloads the page when consent is withdrawn, the only way to stop code already running. Default: `false`. */
  reloadOnWithdraw?: boolean;
  /** Called once for each new name seen on the page. */
  onDiscover?: (entry: Entry) => void;
  /** Called with the record each time the visitor chooses. */
  onConsent?: (record: ConsentRecord) => void;
  /** Called on every change of the state. */
  onChange?: (state: ConsentState) => void;
  /** Clock, in milliseconds. Default: `Date.now`. */
  now?: () => number;
}

/** The consent of a page. */
export interface Consent {
  /** Starts detecting and blocking. Call it before any code that writes cookies. */
  start(): Consent;
  /** Stops everything and gives the browser functions back. */
  stop(): void;
  /** The current state. */
  readonly state: ConsentState;
  /** Calls `fn` now and on every change. Returns the function that unsubscribes. */
  subscribe(fn: (state: ConsentState) => void): () => void;
  /** Whether a vendor is accepted or, without one, whether the category is, with every vendor known in it. */
  allows(category: Category, vendor?: string): boolean;
  /** Accepts every category on offer. Unknown entries stay refused. */
  acceptAll(): void;
  /** Refuses everything that needs consent and deletes what is already there. */
  refuseAll(): void;
  /** Records a choice per category. A category left out keeps its answer, or is refused. */
  save(choices: Choices): void;
  /** Same as `refuseAll()`, under the name the law uses. */
  withdraw(): void;
  /** Opens the preferences panel. */
  open(): void;
  /** Closes the preferences panel without recording a choice. */
  close(): void;
  /**
   * Runs `fn` once, now or as soon as `allows(category, vendor)` is true. Returns the function that cancels it.
   * Name the vendor to load its script: without it, `fn` waits for every vendor of the category.
   */
  whenAllowed(category: Category, fn: () => void, vendor?: string): () => void;
  /**
   * Tells what the visitor reads, so that each record can prove it. The built-in banner does it for you: call this only
   * for an interface of your own. Without an argument, records stop naming a text.
   */
  setNotice(source?: () => { lang: string; text: string }): void;
  /** Adds declarations while the page is running. The visitor is asked again if they need consent. */
  declare(declarations: Declaration[]): void;
}
