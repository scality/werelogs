# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with
code in this repository.

## Commands

Yarn is the package manager (CI runs `yarn install --frozen-lockfile`).
Node >= 22; CI tests on Node 22 and 24.

- `yarn test`: unit tests (`mocha tests/unit/`)
- Single test file: `yarn mocha tests/unit/SimpleLogger.js`; single test: add
  `-g '<test name pattern>'`
- `yarn coverage`: unit tests under nyc
- `yarn ft_test`: functional tests. It packs the module, installs the tarball
  into `tests/functional` and runs mocha there.
- `yarn lint --max-warnings 0`: ESLint (CI fails on any warning)
- `yarn lint_md`: Markdown lint (the `mdlint` from scality/Guidelines). Lines
  are limited to 80 characters, and only files tracked by git are checked.
- `yarn prettier:check`: CI checks formatting of the whole repo. Fix with
  `yarn run prettier --write .`

CI (`.github/workflows/tests.yaml`) runs lint, lint_md, prettier:check, test
and coverage. Run all of them before pushing.

## Architecture

werelogs is a CommonJS logging library that writes one raw JSON object per
line, with no formatting step (see DESIGN.md for why). Public API: `index.js`.
TypeScript declarations: `index.d.ts`, maintained by hand and kept in sync when
the API changes.

How the layers fit together:

- **`index.js`** creates one default `API` instance and exports its `Logger`,
  `configure` (= `reconfigure`), the `Werelogs` (API) class, `getDroppedLines`,
  `configSchema` and `stderrUtils`.
- **`API`** (`lib/api.js`) owns one `Config` and exposes `Logger` already bound
  to that config, so `new Logger('name')` does not take a config argument.
- **`Config`** (`lib/Config.js`) holds level, dump threshold, streams and
  `maxBufferedBytes`. It builds the `SimpleLogger` again whenever `streams` or
  `maxBufferedBytes` change. `update()` validates the configuration that
  results from the update (current values plus the given options) with
  `configSchema` (`lib/configSchema.js`, the joi schema of the JSON options,
  exported for services) extended with `streams`, before changing anything.
  Loggers read `config.logger`, `config.level` and the other values through
  getters on every call, so a reconfiguration applies to existing module
  `Logger`s at once. A `RequestLogger` copies the levels when it is created
  and keeps them for its lifetime.
- **`Logger`** (`lib/Logger.js`) is the per-module logger. It filters by level
  and calls the `SimpleLogger` directly. `newRequestLogger(uids)` creates a
  `RequestLogger` with the default field `name`.
- **`RequestLogger`** (`lib/RequestLogger.js`) is the per-request logger. It
  buffers **every** entry in `this.entries`. Entries at or above `logLevel` are
  written immediately. An entry at or above `dumpThreshold` writes the whole
  buffer, including entries below the log level, then clears it. Request ids
  are a namespaced list, serialized with `:` as separator (so a uid cannot
  contain `:`) into `req_id`. `end()` returns an `EndLogger` that adds
  `elapsed_ms`.
- **`SimpleLogger`** (`lib/SimpleLogger.js`) is the only layer that does I/O.
  It adds `hostname`, `pid`, `level` and `message`, then serializes with
  `fast-safe-stringify`. If that throws, it falls back to
  `safe-json-stringify` and sets `unsafeJSON: true`. Its replacer turns `Error`
  values into plain objects. It also drops lines when a stream backs up: once
  `writableLength >= maxBufferedBytes` and `writableNeedDrain` is set, lines to
  that stream are dropped until `'drain'`, then one `warn` line with
  `droppedLines` is written. The total dropped count is a module-level variable
  so that it survives `SimpleLogger` rebuilds; `getDroppedLines()` exposes it.
- **`LogLevel`** (`lib/LogLevel.js`) lists the levels (`logLevels`) and
  handles their ordering. `shouldLog(level, floor)` is the comparison used
  everywhere.
- **`stderrUtils`** (`lib/stderrUtils.js`) is a separate helper that
  timestamps uncaught exceptions and warnings written to stderr. It does not
  depend on the logger stack.

## Testing conventions

Unit tests replace the real output with `DummyLogger` from `tests/Utils.js`,
either by assigning `config.simpleLogger = dummyLogger` or by passing it to
`RequestLogger`. The dummy records ops and counts per level. `tests/Utils.js`
also provides generators (`genericFilterGenerator`, `loggingMisuseGenerator`)
that loop over every level pair. Use them for level-filtering tests rather than
writing each case by hand.

## Repo notes

- `.git-blame-ignore-revs` lists commits that only reformat code (prettier
  runs). Add new commits of that kind to it.
- README.md is the user-facing documentation. Update it along with
  `index.d.ts` when you change config options or exports.
