<p align="center">
  <a href="https://www.npmjs.com/package/@capilot/cli">
    <img src="https://nodei.co/npm/@capilot/cli.png" alt="@capilot/cli on npm">
  </a>
</p>

<h1 align="center">@capilot/cli</h1>

<p align="center">
  <strong>API Documentation, on Autopilot.</strong>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@capilot/cli">
    <img src="https://img.shields.io/npm/v/%40capilot%2Fcli?logo=npm&label=npm" alt="npm version">
  </a>
  <a href="https://www.npmjs.com/package/@capilot/cli">
    <img src="https://img.shields.io/npm/dm/%40capilot%2Fcli?logo=npm" alt="npm downloads">
  </a>
  <a href="https://github.com/sacchax/capilot/blob/main/LICENSE">
    <img src="https://img.shields.io/badge/license-Apache--2.0-blue.svg" alt="Apache 2.0 license">
  </a>
</p>

**CAPILOT CLI** scans supported source code patterns, discovers Express API routes, and generates API documentation in OpenAPI 3.1 and Markdown formats.

The scanner analyzes source code statically; it does not execute the application being scanned.

## Requirements

- Node.js 20.11 or later
- npm, pnpm, or Yarn

## Installation

Install the CLI as a development dependency:

```bash
# npm
npm install --save-dev @capilot/cli

# pnpm
pnpm add -D @capilot/cli

# yarn
yarn add --dev @capilot/cli
```

## Verify Installation

```bash
# npm
npx capilot --help

# pnpm
pnpm exec capilot --help

# yarn
yarn run capilot --help
```

## Quick Start

Run these commands from the root directory of the API project you want to document.

### 1. Initialize configuration

```bash
# npm
npx capilot init

# pnpm
pnpm exec capilot init

# yarn
yarn run capilot init
```

This creates `capilot.config.ts` in the current working directory. The initializer does not overwrite an existing configuration file.

### 2. Configure CAPILOT

The generated configuration uses `defineConfig` from `@capilot/core`:

```ts
import { defineConfig } from '@capilot/core';

export default defineConfig({
  project: {
    name: 'My API',
    version: '1.0.0',
  },
  source: {
    directory: './src',
    include: ['**/*.ts'],
  },
  framework: 'express',
  output: {
    directory: './docs/api',
    formats: ['openapi', 'markdown'],
  },
});
```

Update the project name, version, and source directory to match your application.

### 3. Scan API endpoints

```bash
# npm
npx capilot scan

# pnpm
pnpm exec capilot scan

# yarn
yarn run capilot scan
```

The scan reports the framework, number of scanned files, discovered endpoints, and warnings.

### 4. Generate documentation

```bash
# npm
npx capilot generate

# pnpm
pnpm exec capilot generate

# yarn
yarn run capilot generate
```

### 5. Validate the OpenAPI document

```bash
# npm
npx capilot validate

# pnpm
pnpm exec capilot validate

# yarn
yarn run capilot validate
```

Validate a specific file:

```bash
# npm
npx capilot validate --file ./docs/api/openapi.json

# pnpm
pnpm exec capilot validate --file ./docs/api/openapi.json

# yarn
yarn run capilot validate --file ./docs/api/openapi.json
```

### 6. Preview documentation

Swagger UI is the default renderer:

```bash
# npm
npx capilot preview

# pnpm
pnpm exec capilot preview

# yarn
yarn run capilot preview
```

Use Redoc:

```bash
# npm
npx capilot preview --renderer redoc

# pnpm
pnpm exec capilot preview --renderer redoc

# yarn
yarn run capilot preview --renderer redoc
```

The preview viewer loads its assets from a CDN, so an internet connection is required to display Swagger UI or Redoc.

## CLI Commands

| Command | Description |
|---|---|
| `capilot init` | Create a starter `capilot.config.ts` file |
| `capilot scan` | Scan source files and discover API endpoints |
| `capilot generate` | Generate OpenAPI and Markdown documentation |
| `capilot validate` | Validate an OpenAPI document |
| `capilot preview` | Preview generated documentation |

Show all available options:

```bash
# npm
npx capilot --help

# pnpm
pnpm exec capilot --help

# yarn
yarn run capilot --help
```

## Generated Files

By default, output is written to `docs/api/`:

```text
docs/
└── api/
    ├── openapi.json
    ├── README.md
    └── preview.html
```

| File | Description |
|---|---|
| `openapi.json` | OpenAPI 3.1 specification |
| `README.md` | Generated API documentation in Markdown |
| `preview.html` | Documentation preview page |

Change the destination using `output.directory` in `capilot.config.ts`.

## Current Scope

- Express is the currently documented framework adapter.
- Route and schema discovery depends on supported static source-code patterns.
- TypeScript and Zod schema analysis covers supported patterns.
- Cross-file schema resolution supports named imports and aliased named imports for supported schemas.
- Dynamic runtime route registration may not be discoverable through static analysis.
- Default imports, namespace imports, re-export chains, and TypeScript path-alias resolution are not covered by the current cross-file schema resolution support.

Review scan output and warnings to understand what was discovered.

## Related Packages

- [`capilot`](https://www.npmjs.com/package/capilot) — unified SDK package
- [CAPILOT GitHub repository](https://github.com/sacchax/capilot)

## Links

- [npm package](https://www.npmjs.com/package/@capilot/cli)
- [GitHub repository](https://github.com/sacchax/capilot)
- [Issues](https://github.com/sacchax/capilot/issues)
- [Author: SACCHA](https://github.com/sacchax)

## License

[Apache-2.0](https://github.com/sacchax/capilot/blob/main/LICENSE)
