# Agent notes

Living gotchas and invariants for working in this monorepo. Keep entries short and actionable. Add new lessons here as they come up.

## GraphQL queries go through codegen

Every subgraph query lives in `packages/seer-pm-sdk/queries/*.graphql` and is reached through the
generated SDK. Do **not** send a query string inline from application code, even a one-off: an
inline query is untyped, so a renamed field or a filter that does not exist on the schema fails at
runtime against the gateway instead of at `tsc`.

Rules:

- Add the operation to the `.graphql` file for its schema, then run `yarn generate` (or
  `yarn workspace @seer-pm/sdk generate:gql`) and call it as `sdk.<OperationName>(variables)`.
- `queries/swapr.graphql` is generated against **both** the Algebra and the algebra-farming
  schemas, so farming operations belong there too; `queries/uniswap.graphql` covers the other DEX
  chains. See `packages/seer-pm-sdk/codegen.ts` for the schema-to-document mapping.
- Use the generated filter types and enums (`Position_Filter`, `OrderDirection`, …) rather than
  string literals, so a bad field is a compile error.
- `generated/` is gitignored and built by `yarn generate`; commit the `.graphql` change only.
- Codegen reads each schema from **one** endpoint (the Uniswap one from mainnet), so a generated
  type is not proof the entity exists on every deployment. `positions` is the live example: it
  exists on mainnet and Gnosis, and not on the Optimism or Base deployments. Availability per chain
  stays a runtime check.
- Give a new operation its own name rather than widening one the UI already uses; extra fields are
  paid for on every existing call site.

## Netlify functions / SDK imports

Netlify functions under `web/netlify/functions` import `@seer-pm/sdk`. Netlify bundles them with `esbuild` (`web/netlify.toml`). Pulling large ESM trees into that graph can fail at runtime with:

`EMFILE: too many open files`

Rules:

- Do **not** add value imports of `@wagmi/core`, `wagmi`, or large packages like `date-fns` to the main SDK barrel (`packages/seer-pm-sdk/src/index.ts`). Type-only imports are fine if they erase at compile time.
- Client-only code that needs wagmi (e.g. SIWE `signIn`) belongs on a dedicated subpath such as `@seer-pm/sdk/sign-in`, not the barrel.
- Prefer existing SDK subpath imports from Netlify when available (`@seer-pm/sdk/market`, `@seer-pm/sdk/market-types`, `@seer-pm/sdk/create-market`, `@seer-pm/sdk/subgraph`, etc.).
- When the web app imports a new SDK subpath in local Vite, add a matching alias in `web/vite.config.ts` (and `web/tsconfig.json` paths) **before** the catch-all `@seer-pm/sdk` → `src/index.ts` alias; otherwise Vite resolves `@seer-pm/sdk/<subpath>` against `index.ts` and fails.
- Historical context: EMFILE / wagmi cleanup in PRs `#324` and `#447`.

## Local dev

Run only `netlify dev` from `web/` and open the app at **http://localhost:3000**. `[dev].command`
starts the Express + Vike dev server on :3000. Under `netlify dev` that server proxies `/.netlify/*`,
`/subgraph` and `/all-markets-search` to the local functions on :8888. Run standalone (`yarn dev`),
it proxies to production.

Don't browse :8888. The production rewrite `/* → /.netlify/functions/index` applies there, so pages
render from whatever old build sits in `web/dist/` and its hashed `/assets/*` 500 in the Vike dev
server (`RunnerError`). Keep `VITE_WEBSITE_URL` and `X_REDIRECT_URI` in `web/.env.local` on :3000.

The CLI starts that server with cwd at the repo root (`base = "/"`). So:

- Tailwind 4 has no config file: `web/src/styles/app.css` imports Tailwind with `source(none)` and
  names every scanned directory with `@source`, relative to that file. Resolved from the root, an
  automatic scan would miss `web/src` and the kit and drop their classes.
- `[dev].envFiles` points at `web/.env*`. Otherwise the CLI reads `.env*` from the root, and the linked
  site's variables (production `X_REDIRECT_URI`, etc.) win over `web/.env.local`.

## `netlify dev` in a git worktree

The Netlify CLI resolves the repo root with `findUp('.git', { type: 'directory' })`. In a git
worktree `.git` is a **file** (`gitdir: …`), so that lookup skips it and `repositoryRoot` ends up
wrong. Since `web/netlify.toml` writes its paths relative to the repo root (`directory =
"web/netlify/functions"`, `command = "node ./web/server"`), every path then gains a second `web/`
segment and dev fails with:

`Error: Cannot find module '…/worktree-branch/web/web/server'`

Running from the repo root does not help either — the CLI does not look inside `web/` for the
config, so it falls back to a static server.

Workaround, from `web/`, overriding just the two paths that double up:

```bash
npx netlify dev -f netlify/functions -c "node ./server" --target-port 3000 -p 8888
```

Functions then serve at `http://localhost:8888/.netlify/functions/<name>`, with project env vars
injected from the linked site. Notes:

- A `*-background` function returns **202 immediately** and runs async — the result (and any auth
  rejection) only shows up in the dev server log, not in the HTTP response.
- Functions import `@seer-pm/sdk` through the package `exports` map, i.e. through `dist/`. Build it
  first or they fail at runtime with `Cannot find module '…/@seer-pm/sdk/dist/market.mjs'`:
  `yarn workspace @seer-pm/sdk build` (needs `generated/` — run `yarn generate` if it is missing).
- Every workspace package a function imports must resolve to built JavaScript. Netlify's bundler
  writes a TypeScript file traced from `node_modules` over the V2 function's entry file, so an
  `exports` map that points at `src/*.ts` deploys a function with no default export
  (`D.handler is not a function`).

### Edge functions need a CLI patch

The CLI computes `repositoryRoot` as the first **directory** named `.git` above the cwd. For a
worktree nested inside the main checkout (our layout, `~/orca-projects/demo/<branch>/`) that is the
main checkout itself; for a worktree outside it there is none, and paths double up as above.

`edge_functions = "web/netlify/edge-functions"` has no CLI flag, so from a nested worktree an
unpatched `netlify dev` silently loads `subgraph.ts` and `og-image*.tsx` from the **main
checkout's branch** (usually `main`). Symptom: `/subgraph?_subgraph=<new key>&_chainId=…` answers
`404 {"error":"Subgraph not found <new key> chainId …"}` even though the branch defines the key
(seen with `orderBook`, 2026-09-14). To check which checkout is being served, look at the
`import("file:///…/web/netlify/edge-functions/…")` lines in the generated
`.netlify/edge-functions-serve/dev.js` (with the patch below it lands in `web/web/.netlify/`, which is
gitignored).

Fix (upstream bug: https://github.com/netlify/cli/issues/7868, open): patch the cached CLI so the
`.git` lookup accepts a file or a directory and keeps the nearest one:

```bash
node scripts/patch-netlify-cli-worktree.mjs
```

It patches every `netlify` install in `~/.npm/_npx` (three files: `base-command.js`,
`get-repo-data.js` and `@netlify/config`'s `repository_root.js`), is idempotent, and has to be
re-run whenever npx pulls a new CLI version. Do **not** use the bare `sed` from the issue: without
`type` find-up defaults to files only, and the main checkout (a real `.git` directory) stops being
detected. With the patch applied, `netlify dev` from a worktree serves that worktree's edge
functions and the `-f`/`-c` overrides above are still needed. Without it, exercise branches that
touch `web/netlify/edge-functions/*` or `packages/seer-pm-sdk/src/subgraph/subgraph-endpoints.ts`
from the root checkout.

`netlify dev` also drops an untracked `deno.lock` next to the cwd; it is a local artifact, not
something to commit.

## Comments justify the current code, not its history

A comment that recounts the previous implementation, or the bug being fixed, costs the next reader
space without telling them anything they can act on, because they never saw the old version. Write the
constraint that makes the present code correct, in the present tense. That is the part that stays
true as the file changes, and the part that stops someone from undoing the decision.

Rules:

- Do not name a past state: no "the previous limit of 30 rejected…", no "it used to match every
  URL", no "a fixed near-white fill stayed light in dark mode".
- State the standing reason instead.
  ✗ `// The previous limit of 30 rejected ordinary corporate addresses.`
  ✓ `// RFC 5321 caps an email path at 254 characters. A lower ceiling turns ordinary long`
  `// corporate addresses into a "badly formatted" error, which points the user at the wrong problem.`
- Conditional phrasing about a **different** choice is fine, because it justifies the code as
  written: "a match here would put the portfolio page on unknown paths that belong to the 404 page".
- Applies to inline comments, JSDoc blocks and CSS comments alike.
- The before/after belongs in the commit message and the PR description, where a reader is asking
  what changed. A comment answers why the code is the way it is.

## Write prose without em dashes

An em dash (—) reads as machine-written, and it is usually standing in for punctuation that carries
more meaning. Use a colon when the second half explains the first, a full stop when it is a separate
thought, and parentheses or commas for an aside.

Rules:

- Do not use `—` in user-facing copy, code comments, JSDoc, or Markdown in this repo.
- Pick the punctuation that does the work:
  ✗ `It is optional — without one you appear under your ENS name.`
  ✓ `It is optional. Without one you appear under your ENS name.`
  ✗ `Rendered only when there are any — a handful of users — so the header keeps its height.`
  ✓ `Rendered only when there are any (a handful of users), so the header keeps its height.`
- Hyphens in compound words (`mark-to-market`) and minus signs are unrelated and stay as they are.

## Styles: the ui-kit and the legacy layer

`web` takes its look from `@seer-pm/ui-kit` (the InfoFi redesign), loaded from source in
`web/src/styles/app.css`. daisyUI is gone.

- New and redesigned screens use the kit's classes (`ef-*`, `if-*`, `sa-*`) and its token utilities
  (`bg-surface`, `text-fg-2`, `border-line`…). App-specific rules for them go in
  `web/src/styles/seer.css`.
- `web/src/styles/legacy.css` and `legacy-theme.css` keep the screens that predate the redesign
  working: they redraw daisyUI's classes (`btn`, `tab`, `modal`…) and the old colour names
  (`bg-base-100`, `text-purple-primary`…) with the kit's tokens. Do not use them in new code; delete
  a rule once nothing uses it.
- The kit's reset (`ef/base.css`) loads in the `base` layer, so utilities and app CSS override it.
