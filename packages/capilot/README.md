<p align="center">
  <a href="https://www.npmjs.com/package/capilot">
    <img src="https://nodei.co/npm/capilot.png" alt="capilot on npm">
  </a>
</p>

<h1 align="center">CAPILOT</h1>

<p align="center">
  <strong>API Documentation, on Autopilot.</strong>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/capilot">
    <img src="https://img.shields.io/npm/v/capilot?logo=npm&label=npm" alt="npm version">
  </a>
  <a href="https://www.npmjs.com/package/capilot">
    <img src="https://img.shields.io/npm/dm/capilot?logo=npm" alt="npm downloads">
  </a>
  <a href="https://github.com/sacchax/capilot/blob/main/LICENSE">
    <img src="https://img.shields.io/badge/license-Apache--2.0-blue.svg" alt="Apache 2.0 license">
  </a>
</p>

**CAPILOT** (Code API Documentation & Integration Tool) is a static source code analysis toolkit for discovering API endpoints and generating documentation in OpenAPI 3.1 and Markdown formats.

This package is the unified SDK entry point for CAPILOT's public modules.

## Installation

Choose your preferred package manager:

```bash
# npm
npm install capilot

# pnpm
pnpm add capilot

# yarn
yarn add capilot
```

## What's Included

The `capilot` package re-exports public APIs from these CAPILOT modules:

- Core configuration and shared types
- Source parser
- Schema analyzer
- Express adapter
- OpenAPI generator and validation
- Markdown exporter

Supporting `@capilot/*` packages are installed automatically as dependencies. You do not need to install them separately.

## SDK Usage

Import public APIs from the unified package entry point:

```ts
import { defineConfig } from 'capilot';
```

For the CLI workflow, install the separate [`@capilot/cli`](https://www.npmjs.com/package/@capilot/cli) package.

## Related Packages

| Package | Description |
|---|---|
| [`@capilot/cli`](https://www.npmjs.com/package/@capilot/cli) | Command-line interface |
| [`capilot`](https://www.npmjs.com/package/capilot) | Unified SDK |

## Links

- [npm package](https://www.npmjs.com/package/capilot)
- [GitHub repository](https://github.com/sacchax/capilot)
- [Issues](https://github.com/sacchax/capilot/issues)
- [Author: SACCHA](https://github.com/sacchax)

## License

[Apache-2.0](https://github.com/sacchax/capilot/blob/main/LICENSE)
