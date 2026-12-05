# Coding Style

Mandatory rules. Violations must be fully revised on request.
The committed code on `main` is the authoritative example.

The top-level sections split on one question: when a violation is fixed, does the effect stay at that spot, or does it reach callers, other files, or saved data?
Rule numbers read `NN-MM`: the tens digit of `NN` is the top-level section, the ones digit is the subsection, and `MM` is the rule.

## 1. Writing Code

Fixing a violation here stays within the spot where it was written.

### 11. Syntax

#### 11-01. Always use braces for control statements

Never omit braces for `if`/`else`/`for` bodies.

```ts
// NG
if (value == null) return [];
// OK
if (value == null) { return []; }
```

#### 11-02. Explicit return for object literals in arrow functions

Use a block body with explicit `return` instead of `=> ({ ... })`. Non-object implicit returns are fine.

```ts
// NG
items.map(item => ({ id: item.id, name: item.name }));
// OK
items.map(item => { return { id: item.id, name: item.name }; });
// OK (non-object)
items.map(item => item.name);
```

#### 11-03. Parenthesise comparison operands when mixing operators

When `&&`/`||` and comparison operators (`===`, `!==`, `>`, `>=`, `<`, `<=`, `==`, `!=`) appear together, wrap each **comparison** operand in parentheses. Operands that contain no infix operator (method calls, identifiers, property accesses) are already unambiguous and do **not** need parentheses.

```ts
// NG — comparison without parens
if (match.matchType === "relationLabel" && toolbarCanvasElement != null) {

// OK — each comparison-containing operand is wrapped
if ((match.matchType === "relationLabel") && (toolbarCanvasElement != null)) {

// OK — method call needs no extra parens (self-contained, no infix operator inside)
(currentPerspective == null) || currentPerspective.containsModel(id)

// OK — plain identifiers with only &&/|| need no parens
if (isActive && isValid) {
```

Oxlint: `@stylistic/no-mixed-operators` (loaded as a JS plugin) with comparison and logical operators in one group.

#### 11-04. Avoid negation with `!` — use explicit comparison

| Situation | NG | OK |
|---|---|---|
| Boolean flag | `!isActive` | `isActive === false` |
| Method return | `!method()` | `method() === false` |
| Null check | `!obj` | `obj == null` |

```ts
// NG
if (!isOpen || !resizingDirection.isResizing()) {
// OK
if ((isOpen === false) || (resizingDirection.isResizing() === false)) {
```

Exceptions:
- When `!` is the only practical option.
- JSX attributes such as `disabled={!isValid}` — expanded comparisons widen the JSX and hurt readability.

Not enforced by Oxlint — manual review rule.

### 12. Function Bodies

#### 12-01. No single-letter or abbreviated variable names

No `t`, `v`, `p`, `g`, `m`, `ct`, `el`, `tmp`. Use meaningful names. Applies to `map`/`filter`/`find`/`reduce` callbacks too.

```ts
// NG
tools.find(t => t[0] === name);
// OK
tools.find(tool => tool[0] === name);
```

#### 12-02. Give intermediate values and long lambdas a name

Bind intermediate values to named variables before passing them as arguments. Extract long lambdas (10+ lines) into named functions (`initCallbackForXxx`, `buildXxx`, etc.). Short lambdas (1–5 lines) are acceptable inline.

```ts
// NG
return initToolJsonResponse(items.map(item => toSummary(ctx, item)));
// OK
const responses = items.map(item => toSummary(ctx, item));
return initToolJsonResponse(responses);
```

```ts
// NG
return ["name", config, async (args) => { /* 10+ lines */ }];

// OK
return ["name", config, initCallbackForXxx(deps)] as const;
const initCallbackForXxx = (deps: Deps): ToolCallback<typeof schema> => {
    return async (args) => { /* ... */ };
};
```

Exceptions:
- Continuous conversion pipelines with no meaningful intermediate name (e.g. `ErdDocument.toObject(JSON.parse(content))`).
- `Array.from(iterable)` wrappers required by TypeScript syntax (e.g. `Array.from(map.values()).map(...)`). Split only if the argument itself is long.
- Skip lambda extraction if the only possible target is a nested function within the same parent (the lambda captures mutable local state). That doesn't improve readability. Extract only when the result can be a file-top-level function.

#### 12-03. Do not hide state changes from the reader

Return the result instead of mutating arrays or objects passed in. Never call a method that changes state (setState, model update, focus, dispatch, I/O) inside an `if`/`while`/ternary condition. A condition is read as a check of the current state; a state change hidden there is overlooked by the reader. Run the change as its own statement, bind its result to a named variable, and branch on that variable.

```ts
// NG
const collectItems = (source: Source[], results: Item[]) => { results.push(toItem(source[0])); };
// OK
const collectItems = (source: Source[]): Item[] => { return source.map(src => toItem(src)); };
```

```ts
// NG — the condition itself reorders the models
if (shiftPerspectiveAt(index, shift)) {
    requestFocus(index + shift);
}

// OK — the state change is its own statement; the condition only reads its result
const shifted = shiftPerspectiveAt(index, shift);
if (shifted) {
    requestFocus(index + shift);
}
```

Not enforced by Oxlint — manual review rule.

#### 12-04. Prefer functional array operations over imperative loops

Use `map`/`filter`/`flatMap` instead of `for` loops. Exception: complex stateful accumulation where the functional form hurts readability.

```ts
// NG
const results: Item[] = [];
for (const src of source) { if (isValid(src)) { results.push(toItem(src)); } }
// OK
const results = source.filter(src => isValid(src)).map(src => toItem(src));
```

### 13. File Layout & Comments

#### 13-01. Define in call order — callers above callees

A definition must come after the first definition that references it. Entry points (exported / public API) go at the top, internal helpers below, so the file reads top-down in execution order.

Class methods obey the same rule. Never group all public methods first and all private ones after: put a private method directly below the public method that calls it.

```ts
// NG — helper above its caller
const buildHeader = (table: TableModel): string => { /* ... */ };
export const createDdl = (document: ErdDocument): string => { return buildHeader(table); };

// OK
export const createDdl = (document: ErdDocument): string => { return buildHeader(table); };
const buildHeader = (table: TableModel): string => { /* ... */ };
```

```ts
// NG — public block, then private block
class DdlCreator {
    public create() { return this.tableQuery(); }
    public createIndex() { /* ... */ }
    private tableQuery() { /* ... */ }
}

// OK — the private method sits under the caller that needs it
class DdlCreator {
    public create() { return this.tableQuery(); }
    private tableQuery() { /* ... */ }
    public createIndex() { /* ... */ }
}
```

Exception: only when the order is impossible — a value evaluated at module load (`const CONFIG = buildConfig();`) or anything else that would break compilation (TDZ).

Not enforced by Oxlint — manual review rule.

#### 13-02. Comments record design intent, not work notes

A comment must explain *why* the code is shaped this way — rationale that stays true whenever the code is next read. Never leave the notes you made while editing.

- **No point-in-time references**: `main`, "previously", "the existing file", "so far" name the state at writing time and become noise once that state moves. Describe the invariant, not its diff against a past version.
- **No change log**: "added X", "changed to Y", "now supports Z" belong in commit messages, not comments.
- **No how-only**: a comment that only restates what the line does is noise; delete it or replace it with the reason.

```ts
// NG — leans on a moving baseline / pure edit memo
// simple keeps the previous format (entityType key omitted = compatible with existing file)

// OK — states the invariant and why, readable at any future point
// entityType is the struct discriminator; a simple column omits it by definition.
```

Not enforced by Oxlint — manual review rule.

#### 13-03. JSDoc is English; ordinary comments may be Japanese

A JSDoc block (`/** ... */`) documents the public interface of a component, function, or type —
write it in English so the API contract reads consistently across the codebase. Ordinary comments
(`//`, or `/* */` that is not a JSDoc block) capture implementation notes and may be written in
either language.

```ts
// NG — JSDoc in Japanese
/** 指定すると、この名前に紐づけて位置とサイズをタブ内で記憶する。 */
layoutName?: string;

// OK — JSDoc in English
/** When provided, position and size are remembered, keyed by this name. */
layoutName?: string;

// OK — ordinary comment, Japanese is fine
// 比率は不変なので、ビューポートを更新して再描画するだけで四辺の比率が保たれる。
```

Not enforced by Oxlint — manual review rule.

## 2. Design

Fixing a violation here affects callers, other files, or saved data.

### 21. State & Data Models

#### 21-01. One state is one string union — never two or more booleans

Never encode a single state as multiple booleans. N booleans make 2^N combinations representable while only a few are legal, and no reader can tell which. Name every state in a string union, and assign the whole value on each transition — partial field updates are what let meaningless intermediate combinations appear.

```ts
// NG — 4 combinations representable, 3 legal, and the only read collapses both flags anyway
type RemoteSyncState = { suspended: boolean, inFlight: boolean };
if ((state.suspended === true) || (state.inFlight === true)) { return; }

// OK — illegal combinations are unrepresentable
type RemoteSyncState = "idle" | "syncing" | "unauthorized";
if (state !== "idle") { return; }
```

Applies equally to sibling `useState`/`useRef` flags describing one subject (`isLoading` + `isError`, `availableGrabbing` + `isGrabbing`).

Exception: independent attributes that merely share an object (`primaryKey`, `notNull`, `unique` on a column). These are not phases of one subject — every combination is legal.

Not enforced by Oxlint — manual review rule.

#### 21-02. Model fields must stay backward compatible

`.erd` files are a JSON serialization of `src/models/` with no schema version. A model's `toObject` must treat a missing field as "not yet saved," not as an error — files saved before the field existed must keep loading.

```ts
// NG — requireProperty throws PropertyNotExistsError on files saved before this field existed
requireProperty(obj, "notNull");
const notNull = obj.notNull as boolean;

// OK — absent field falls back to a default
const notNull = obj.notNull != null ? obj.notNull as boolean : false;
```

Never remove or repurpose a field that has shipped — older files still contain it.

Not enforced by Oxlint — manual review rule.

### 22. Public API

#### 22-01. Publish capability through a named contract, not bare function exports

Do not `export` functions directly with no declared contract — a file that keeps exporting functions this way
accumulates an unreadable, unbounded export list. Declare the module's public surface as a named contract
instead. Choose the shape by whether the module holds instance state:

- **Stateless set of operations** — a `type` plus one `const` object with the **same PascalCase name**
  (mandatory). Data members (e.g. `OPTION_SPECS`) may sit beside the operations. The PascalCase call site
  (`TableNotation.tableName(...)`) tells the reader this is a stateless call, not a method on an instance.
  A stateless class (`private constructor()` + `public static` members) is not allowed: it only adds a wrapper
  and indentation. Publish the `const` as the module's default export when the file is named after it. Use a named
  export when the module's default is already taken by another value, or when the file is a collection of unrelated
  exports (e.g. `util.ts`): a default whose name differs from its file name hides what the file exports.
- **Holds instance state** (fields set by a constructor/factory, instance methods) — a class.

```ts
// NG — functions exported directly; no declared contract, and the export list grows unchecked
export const toTableName = (tableModel: TableModel): string => { ... };
export const toIndentWidth = (nestCount: number): number => { ... };

// NG — camelCase const reads like an instance variable, not a stateless operation set
export const tableNotation: TableNotation = { tableName: toTableName, indentWidth: toIndentWidth } as const;

// NG — named export in a file dedicated to this const (named after it) while the module's default is free
export const TableNotation: TableNotation = { tableName: toTableName, indentWidth: toIndentWidth } as const;

// NG — stateless class: wrapper and indentation with no instance state
export default class TableNotation {
    private constructor() { /* do nothing */ }
    public static tableName(tableModel: TableModel): string { ... }
    public static indentWidth(nestCount: number): number { ... }
}

// OK — type, top-level functions, then one const object with the same name as the type
type TableNotation = {
    tableName: (tableModel: TableModel) => string,
    indentWidth: (nestCount: number) => number
};
const toTableName = (tableModel: TableModel): string => { ... };
const toIndentWidth = (nestCount: number): number => { ... };
const TableNotation: TableNotation = { tableName: toTableName, indentWidth: toIndentWidth } as const;
export default TableNotation;

// OK — instance state (regexes) makes a class the right shape
export class TableFilter {
    private readonly regexes: readonly RegExp[];
    private constructor(regexes: readonly RegExp[]) { this.regexes = regexes; }
    public static parse(patterns: readonly string[]): TableFilterResult { ... }
    public filterTables(snapshot: SchemaSnapshot): SchemaSnapshot { ... }
}
```

A single operation still gets a named type (a function-type alias or a one-member `type`), not a bare export.
Export the `type` itself only when another directory imports it (23-02).

Exception: a module that exports only types is exempt — types cannot be wrapped in a value export. Keep such
a module's imports to the minimum the type definitions themselves require, so it stays a neutral dependency
(e.g. `schema-snapshot.ts`, `schema-difference.ts`).

Not enforced by Oxlint — manual review rule.

#### 22-02. Public method names state what the caller wants, not how the class decides

A public name that encodes the internal strategy (`deleteUnreferencedXxx`, `cleanupDanglingXxx`, `pruneOrphanedXxx`) forces callers to work out which method matches their situation — that is internal detail leaking through the API. Name the caller's intent; keep strategy words for private members.

```ts
// NG — the name publishes the deletion strategy
storage.deleteUnreferencedModels(referencedShareIds, existingColumnIds, existingGroupIds);

// OK — explicit target, or "keep what still matches"
storage.deleteStructShare(structShareModelIds);
storage.retain(referencedColumnShareIds, existingColumnModelIds, existingColumnGroupIds);
```

Not enforced by Oxlint — manual review rule.

#### 22-03. Consistency maintenance must not leak into callers

A method that repairs or re-synchronises internal data (cleanup / prune of dangling references, deletion of unreferenced models) must be `private`, invoked from inside the domain operation or from the single common update path (e.g. `ErdDocument.doUpdate`) — never left for each caller to remember. When a class cannot judge consistency alone, pass it the facts it lacks (e.g. "ids still referenced"), not decisions computed by the caller (e.g. "ids to delete").

```ts
// NG — caller computes the deletion and must remember the follow-up repair
storage.deleteColumnShare(orphanedIds).cleanupDanglingStructReferences(columnIds);

// OK — common update path passes facts; the storage decides internally
storage.retain(referencedShareIds, existingColumnIds, existingGroupIds);
```

Not enforced by Oxlint — manual review rule.

### 23. Module Boundaries & Dependencies

#### 23-01. A directory's `index` re-exports only — no implementation

When a module's public surface is a directory rather than a single file, `index.ts`/`index.tsx` contains
nothing but re-export statements. All implementation — including private helpers tightly coupled to the
module (`initXxx`, `doXxx`) — lives in sibling files inside the directory, which are forbidden to be
imported from outside except through the index.

Helpers shared only inside one directory live in that directory's `support.ts` (or a
`support/` directory), not re-exported through the public contract.

```
src/models/schema/schema-migration-ddl/
├── index.ts             // the entire file is re-exports; no implementation
├── migration-ddl.ts      // implementation
└── *.ts                 // other internal modules — import only within this directory
```

```ts
// index.ts — this is the whole file, nothing else
export type { DestructivePolicy } from "~/models/schema/schema-migration-ddl/migration-statement";
export type { MigrationDdl } from "~/models/schema/schema-migration-ddl/migration-ddl";
export { default as MigrationDdlBuilder } from "~/models/schema/schema-migration-ddl/migration-ddl";
```

Oxlint: `no-restricted-imports` in `.oxlintrc.json` with a `patterns` entry for the directory (e.g. `["**/schema-migration-ddl/*"]`), and an `overrides` entry for the directory itself that lists every pattern except its own (an override replaces the whole rule option, so each file set must carry all patterns that apply to it).

#### 23-02. Do not export what no other directory imports

Do not `export` a type or constant that no other directory imports — arguments/return types used only
internally (e.g. `BuildMigrationDdlArgs`) stay unexported; callers pass an object literal and let the return
value be inferred.

Not enforced by Oxlint — manual review rule.

#### 23-03. No reverse-direction imports between parent and nested models

A nested/child model must never import its parent model. If both need a shared type or helper function, extract it into a dedicated neutral module with zero model imports (e.g. `ColumnEntry.ts`), not into the parent model's file.

```ts
// NG — ColumnStructModel (nested) imports its parent TableModel
import { ColumnEntry } from "~/models/database/TableModel";

// OK — both import the shared type from a neutral module
import { ColumnEntry } from "~/models/database/ColumnEntry";
```

Not enforced by Oxlint — manual review rule.

#### 23-04. `src/extension/` is import-only for the VSCode extension

Code outside the VSCode extension package (React components, shared logic, etc.) must never import from `src/extension/`. The extension package may import from the rest of the app, never the reverse.

```ts
// NG — a React component reaching into the extension package
import { STORAGE_KEY } from "~/extension/UserPreferenceBroadcaster";
```

Not enforced by Oxlint — manual review rule.

#### 23-05. A constant or type belongs to the module that owns its meaning

A constant or type used on both sides belongs to the module that owns its meaning (the class or type that defines the concept), not to the extension package and not to a catch-all file.

```ts
// NG — a catch-all constants file gathers unrelated owners
import { THEME_PREFERENCE_STORAGE_KEY } from "~/components/theme-constant";

// OK — the extension imports the constant from the class that owns its meaning
import ThemePreferenceValue from "~/components/theme/ThemePreferenceValue";
const key = ThemePreferenceValue.STORAGE_KEY;
```

Exception: `src/components/constant.ts` is reserved for foundational constants of the whole app that have no single owner
(e.g. `ERD_MESSAGE_EVENT_SOURCE`, the identifier of the webview/extension protocol). "Shared by several files" alone does not qualify.

Not enforced by Oxlint — manual review rule.
