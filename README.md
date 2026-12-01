# CAPILOT v0.1.0

**API Documentation, on Autopilot.**

CAPILOT (*Code API Documentation & Integration Tool*) statically analyzes source code to discover Express API endpoints and generate API documentation in OpenAPI 3.1 and Markdown formats.

Created and maintained by **SACCHA** — [@sacchax](https://github.com/sacchax).

## Features

- Static source scanning without executing the scanned application code.
- Express route discovery, including supported routers and nested route prefixes.
- TypeScript and Zod schema analysis for supported patterns.
- Cross-file schema resolution for supported named imports.
- OpenAPI 3.1 and Markdown documentation generation.
- OpenAPI structure and local `$ref` validation.
- Documentation preview with Swagger UI or Redoc.
- CLI commands: `init`, `scan`, `generate`, `validate`, and `preview`.

## Requirements

- Node.js 20.11 or later
- pnpm 10 or later

## Installation

```bash
git clone https://github.com/sacchax/capilot.git
cd capilot
pnpm install
pnpm build
```

## Usage

Run CAPILOT commands from the root of the project you want to scan.

Initialize the configuration:

```bash
node packages/cli/dist/index.js init
```

Edit `capilot.config.ts` to match your source project. Example:

```ts
import { defineConfig } from '@capilot/core';

export default defineConfig({
  project: { name: 'My API', version: '1.0.0' },
  source: {
    directory: './src',
    include: ['**/*.ts'],
    exclude: ['**/*.test.ts', '**/*.spec.ts'],
  },
  framework: 'express',
  output: {
    directory: './docs/api',
    formats: ['openapi', 'markdown'],
  },
});
```

Run the CLI:

```bash
# Scan API endpoints
node packages/cli/dist/index.js scan

# Generate documentation
node packages/cli/dist/index.js generate

# Validate the generated OpenAPI document
node packages/cli/dist/index.js validate

# Create a Swagger UI preview
node packages/cli/dist/index.js preview

# Create a Redoc preview
node packages/cli/dist/index.js preview --renderer redoc
```

## Output

By default, generated documentation is written to `docs/api/`:

- `openapi.json` — OpenAPI 3.1 specification.
- `README.md` — endpoint documentation in Markdown.
- `preview.html` — interactive documentation preview.

Swagger UI and Redoc load their viewer assets from a CDN when the preview is opened, so an internet connection is required to render the UI. CAPILOT embeds the OpenAPI specification in the generated HTML; CAPILOT does not upload the specification.

## Changelog

### v0.1.0

- Initial CAPILOT release.
- Static source scanning and Express route discovery.
- TypeScript and Zod schema analysis.
- Cross-file schema resolution for supported named imports.
- OpenAPI 3.1 generation and validation.
- Markdown documentation export.
- Swagger UI and Redoc documentation previews.
- CLI commands for initialization, scanning, generation, validation, and preview.

## Creator

**SACCHA** — [GitHub @sacchax](https://github.com/sacchax).

## License

Apache-2.0. See [LICENSE](LICENSE).
