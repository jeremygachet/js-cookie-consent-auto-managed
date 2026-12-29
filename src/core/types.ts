export type Lang = "fr" | "en";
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
  purpose?: string | Record<Lang, string>;
  duration?: string | Record<Lang, string>;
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
  readonly purpose?: string | Record<Lang, string>;
  readonly duration?: string | Record<Lang, string>;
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

export interface ConsentOptions {
  registry?: Declaration[];
  storage?: "local" | "cookie" | StorageAdapter;
  storageKey?: string;
  maxAgeDays?: number;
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
