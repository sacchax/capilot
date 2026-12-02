# CAPILOT

**API Documentation, on Autopilot.**

<!-- Package registry -->
<p align="center">
  <a href="https://www.npmjs.com/package/capilot">
    <img src="https://img.shields.io/npm/v/capilot?logo=npm&label=capilot" alt="npm version">
  </a>
  <a href="https://www.npmjs.com/package/%40capilot%2Fcli">
    <img src="https://img.shields.io/npm/v/%40capilot%2Fcli?logo=npm&label=%40capilot%2Fcli" alt="CLI npm version">
  </a>
  <a href="https://www.npmjs.com/org/capilot">
    <img src="https://img.shields.io/badge/npm-%40capilot-CB3837?logo=npm" alt="CAPILOT npm organization">
  </a>
</p>

CAPILOT (Code API Documentation & Integration Tool) is a static source code analysis tool that discovers API endpoints and generates API documentation in **OpenAPI 3.1** and **Markdown** formats.

Built and maintained by **SACCHA** — [@sacchax](https://github.com/sacchax).

---

## Overview

CAPILOT helps developers generate API documentation from their source code without executing the application being scanned.

It scans supported source files, discovers Express routes, analyzes supported TypeScript and Zod schemas, and generates documentation artifacts that can be validated and previewed.

## Features

- **Static source scanning** — analyzes source code without executing the scanned application.
- **Express route discovery** — detects supported Express routes, routers, nested router prefixes, route parameters, and chained `app.route()` declarations.
- **TypeScript schema analysis** — extracts supported types and interfaces.
- **Zod schema analysis** — analyzes supported Zod schema patterns.
- **Cross-file schema resolution** — supports named imports and aliased named imports for supported schemas.
- **OpenAPI 3.1 generation** — creates an OpenAPI specification from discovered endpoints.
- **OpenAPI validation** — validates generated or supplied OpenAPI documents.
- **Markdown export** — generates readable API documentation in Markdown.
- **Documentation preview** — preview generated documentation with Swagger UI or Redoc.
- **CLI** — initialize, scan, generate, validate, and preview documentation.
- **Unified SDK** — access CAPILOT's public modules through one package.

## Requirements

- Node.js **20.11 or later**
- npm, pnpm, or Yarn

Use the package manager already used by your project. You do not need to install all three.

## Packages

CAPILOT provides two primary packages for end users:

| Package        | Purpose                                                          |
| -------------- | ---------------------------------------------------------------- |
| `@capilot/cli` | Command-line interface for scanning and generating documentation |
| `capilot`      | Main SDK package and unified public API                          |

### npm Registry

- [capilot](https://www.npmjs.com/package/capilot)
- [@capilot/cli](https://www.npmjs.com/package/@capilot/cli)
- [CAPILOT npm organization](https://www.npmjs.com/org/capilot)

Supporting packages in the `@capilot/*` scope are installed automatically as dependencies. You generally do not need to install them individually.

The CLI and SDK are separate entry points. Install the CLI for command-line workflows. Install the SDK only if you want to integrate CAPILOT modules directly into your own code.

## Installation

### Install the CLI

Choose **one** package manager:

```bash
# npm
npm install --save-dev @capilot/cli

# pnpm
pnpm add -D @capilot/cli

# yarn
yarn add --dev @capilot/cli
```

Check that the CLI is available:

```bash
# npm
npx capilot --help

# pnpm
pnpm exec capilot --help

# yarn
yarn run capilot --help
```

### Install the SDK

Install the unified SDK only if you need to use CAPILOT from application code:

```bash
# npm
npm install capilot

# pnpm
pnpm add capilot

# yarn
yarn add capilot
```

## Quick Start

Run the following commands from the root directory of the API project you want to document.

### 1. Initialize a configuration file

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

The generated configuration imports `defineConfig` from `@capilot/core`. A starter configuration looks like this:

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

Update the project details and source directory to match your application.

### Configuration options

| Option                | Description                                                         |
| --------------------- | ------------------------------------------------------------------- |
| `project.name`        | API project name                                                    |
| `project.version`     | API version                                                         |
| `project.description` | Optional API description                                            |
| `source.directory`    | Directory containing source files to scan                           |
| `source.include`      | Glob patterns for source files to include                           |
| `source.exclude`      | Glob patterns for source files to exclude                           |
| `framework`           | Framework adapter; currently documented setup uses `express`        |
| `output.directory`    | Directory where generated documentation is written                  |
| `output.formats`      | Documentation formats to generate, such as `openapi` and `markdown` |

### 3. Scan API endpoints

```bash
# npm
npx capilot scan

# pnpm
pnpm exec capilot scan

# yarn
yarn run capilot scan
```

CAPILOT scans the configured source directory and reports the framework, number of scanned files, discovered endpoints, and warnings.

### 4. Generate documentation

```bash
# npm
npx capilot generate

# pnpm
pnpm exec capilot generate

# yarn
yarn run capilot generate
```

CAPILOT scans the source files and generates the configured documentation formats in the output directory.

### 5. Validate the OpenAPI document

```bash
# npm
npx capilot validate

# pnpm
pnpm exec capilot validate

# yarn
yarn run capilot validate
```

To validate a specific file:

```bash
# npm
npx capilot validate --file ./docs/api/openapi.json

# pnpm
pnpm exec capilot validate --file ./docs/api/openapi.json

# yarn
yarn run capilot validate --file ./docs/api/openapi.json
```

### 6. Preview the documentation

Open the generated documentation preview:

```bash
# npm
npx capilot preview

# pnpm
pnpm exec capilot preview

# yarn
yarn run capilot preview
```

Use Redoc as the preview renderer:

```bash
# npm
npx capilot preview --renderer redoc

# pnpm
pnpm exec capilot preview --renderer redoc

# yarn
yarn run capilot preview --renderer redoc
```

Swagger UI is the default renderer.

## CLI Commands

| Command            | Description                                  |
| ------------------ | -------------------------------------------- |
| `capilot init`     | Create a starter `capilot.config.ts` file    |
| `capilot scan`     | Scan source files and discover API endpoints |
| `capilot generate` | Generate API documentation                   |
| `capilot validate` | Validate an OpenAPI document                 |
| `capilot preview`  | Preview generated documentation              |

Display CLI help:

```bash
# npm
npx capilot --help

# pnpm
pnpm exec capilot --help

# yarn
yarn run capilot --help
```

## SDK Usage

The `capilot` package is the unified SDK entry point. It re-exports public APIs from CAPILOT's core, parser, schema, Express adapter, OpenAPI generator, and Markdown exporter packages.

For example, import the public configuration helper:

```ts
import { defineConfig } from 'capilot';
```

Install the CLI separately if you also want to use terminal commands. Installing the SDK does not replace the CLI installation.

## Generated Output

By default, generated files are written to `docs/api/`:

```text
docs/
└── api/
    ├── openapi.json
    ├── README.md
    └── preview.html
```

| File           | Description                                              |
| -------------- | -------------------------------------------------------- |
| `openapi.json` | Generated OpenAPI 3.1 specification                      |
| `README.md`    | Generated API documentation in Markdown                  |
| `preview.html` | HTML page for previewing the generated API documentation |

Change the destination through `output.directory` in `capilot.config.ts`.

### Preview notes

- The preview page supports Swagger UI and Redoc.
- Viewer assets are loaded from a CDN when the preview is opened, so an internet connection is required to display the viewer.
- CAPILOT embeds the OpenAPI specification into the generated preview HTML. The specification is not uploaded by CAPILOT.

## How CAPILOT Works

1. Reads the configured source directory.
2. Discovers supported source files.
3. Statically analyzes supported Express route declarations and schema patterns.
4. Builds an endpoint representation.
5. Generates the selected documentation formats.
6. Lets you validate and preview the generated OpenAPI documentation.

CAPILOT does not execute the application code it scans.

## Current Scope and Limitations

CAPILOT focuses on static analysis and currently supports the patterns implemented by its source scanner and adapters.

- Express is the currently documented framework adapter.
- Route and schema discovery depends on supported source-code patterns.
- Cross-file schema resolution currently covers supported named imports and aliased named imports.
- Default imports, namespace imports, re-export chains, and TypeScript path-alias resolution are not covered by the current cross-file schema resolution support.
- TypeScript and Zod analysis is limited to supported schema patterns.
- Static analysis may not discover routes or schemas assembled dynamically at runtime.

If a route or schema is not represented by a supported static pattern, review the scan output and warnings rather than assuming it will be included in the generated documentation.

## Development

Clone the repository:

```bash
git clone https://github.com/sacchax/capilot.git
cd capilot
```

Install the monorepo dependencies and build the workspace:

```bash
pnpm install
pnpm build
```

The repository is a pnpm workspace. Use pnpm for repository development even though published CAPILOT packages can be installed into consumer projects with npm, pnpm, or Yarn.

## Contributing

Issues and pull requests are welcome.

Before opening a pull request:

1. Check whether the issue or feature is already reported.
2. Keep changes focused and consistent with the existing project structure.
3. Include relevant tests or reproduction steps when applicable.
4. Update documentation when behavior or usage changes.

## Author

**SACCHA**

- GitHub: [@sacchax](https://github.com/sacchax)
- Repository: [sacchax/capilot](https://github.com/sacchax/capilot)

## License

CAPILOT is licensed under the [Apache License 2.0](LICENSE).
