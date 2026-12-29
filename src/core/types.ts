/** Built-in languages. */
export type Lang = "en" | "fr" | "de" | "es" | "it";
/** One text for every language, or one per language. English is used when a language is missing. */
export type LocalizedText = string | ({ en: string } & Partial<Record<Lang, string>>);
export type Kind = "cookie" | "local" | "session";
export type Category = "necessary" | "functional" | "analytics" | "marketing" | "unclassified";
export type ConsentCategory = "functional" | "analytics" | "marketing";

export interface Declaration {
  /** Exact name, or with `*` wildcards. */
  name: string;
  /** Default: "cookie". */
  kind?: Kind | Kind[];
  category: Exclude<Category, "unclassified">;
  vendor?: string;
  purpose?: LocalizedText;
  duration?: LocalizedText;
  exempt?: boolean;
  hosts?: string[];
}

export interface Signature {
  patterns: string[];
  kinds?: Kind[];
  hosts: string[];
  category: Exclude<Category, "unclassified">;
  vendor: string;
  purpose: Record<Lang, string>;
}

/** How a name got its category. */
export type Source = "declared" | "signature" | "unknown";

export interface Suggestion {
  category: Exclude<Category, "unclassified">;
  purpose: Record<Lang, string>;
}

export interface Entry {
  /** Cookie or storage name (a pattern for declarations not yet seen), or a host for a held resource. */
  readonly name: string;
  readonly kind: Kind | "resource";
  readonly category: Category;
  readonly vendor?: string;
  readonly purpose?: LocalizedText;
  readonly duration?: LocalizedText;
  readonly exempt: boolean;
  readonly source: Source;
  /** The declaration or signature pattern that matched. */
  readonly pattern?: string;
  /** True once the name was actually seen on the page. */
  readonly observed: boolean;
  readonly blocked: boolean;
  readonly suggestion?: Suggestion;
}

export type Choices = Partial<Record<ConsentCategory, boolean>>;

export interface ConsentRecord {
  v: 1;
  at: number;
  choices: Choices;
  /** `category:vendor` pairs shown when the choice was made. */
  covered: string[];
  /** Policy revision in force. Absent means 1. */
  revision?: number;
  /** Random identifier of this decision, for the proof of consent. It identifies a choice, not a person. */
  id?: string;
}

export interface StorageAdapter {
  get(): string | null;
  set(value: string): void;
  remove(): void;
}

export interface ConsentState {
  readonly status: "undecided" | "decided";
  readonly choices: Readonly<Choices>;
  readonly entries: readonly Entry[];
  readonly needsPrompt: boolean;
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
  registry?: Declaration[];
  /** Where the choice is kept. Default: `"local"`. Use `"cookie"` when the server must read it. */
  storage?: "local" | "cookie" | StorageAdapter;
  storageKey?: string;
  /** Days before asking again. Default: 182, the six months the CNIL recommends. */
  maxAgeDays?: number;
  /** Increase it when your purposes change: every visitor is asked again. Default: 1. */
  revision?: number;
  /** Sends each choice to your server, so that you can keep the proof of consent. */
  endpoint?: string | EndpointOptions;
  mode?: "enforce" | "observe";
  autoBlock?: boolean;
  reloadOnWithdraw?: boolean;
  onDiscover?: (entry: Entry) => void;
  onConsent?: (record: ConsentRecord) => void;
  onChange?: (state: ConsentState) => void;
  now?: () => number;
}

export interface Consent {
  start(): Consent;
  stop(): void;
  readonly state: ConsentState;
  subscribe(fn: (state: ConsentState) => void): () => void;
  allows(category: Category, vendor?: string): boolean;
  acceptAll(): void;
  refuseAll(): void;
  save(choices: Choices): void;
  withdraw(): void;
  open(): void;
  close(): void;
  whenAllowed(category: Category, fn: () => void): () => void;
  declare(declarations: Declaration[]): void;
}
