#!/usr/bin/env node
import { Command } from 'commander';
import { resolve } from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createJiti } from 'jiti';
import { discoverSourceFiles } from '@capilot/parser';
import { ExpressAdapter } from '@capilot/adapter-express';
import { generateOpenApi, generateOpenApiPreviewHtml, validateOpenApi } from '@capilot/openapi';
import { generateMarkdown } from '@capilot/exporter-markdown';
import type { CapilotConfig } from '@capilot/core';

const program = new Command();

program
  .name('capilot')
  .description('Generate API documentation from your source code.')
  .version('0.1.0');

program
  .command('init')
  .description('Create a starter capilot.config.ts file.')
  .option('--force', 'Overwrite an existing capilot.config.ts file.')
  .action(async (options: { force?: boolean }) => {
    const configPath = resolve('capilot.config.ts');
    const config = `import { defineConfig } from '@capilot/core';\n\nexport default defineConfig({\n  project: { name: 'My API', version: '1.0.0' },\n  source: { directory: './src', include: ['**/*.ts'] },\n  framework: 'express',\n  output: { directory: './docs/api', formats: ['openapi', 'markdown'] },\n});\n`;

    if (options.force) {
      await writeFile(configPath, config, 'utf8');
      console.log('Overwrote capilot.config.ts');
      return;
    }

    try {
      await writeFile(configPath, config, { flag: 'wx' });
      console.log('Created capilot.config.ts');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      console.log('capilot.config.ts already exists. No files were modified.');
    }
  });

async function loadConfig(): Promise<CapilotConfig> {
  const configPath = resolve('capilot.config.ts');
  try {
    const jiti = createJiti(process.cwd(), { interopDefault: true });
    return (await jiti.import(configPath)) as CapilotConfig;
  } catch (cause) {
    throw new Error('Could not load capilot.config.ts. Run "capilot init" first.', { cause });
  }
}

async function runScan() {
  const config = await loadConfig();
  const root = resolve(config.source.directory);
  const sourceFiles = await discoverSourceFiles({
    root,
    ...(config.source.include !== undefined ? { include: config.source.include } : {}),
    ...(config.source.exclude !== undefined ? { exclude: config.source.exclude } : {}),
  });

  const adapter = new ExpressAdapter();
  const result = await adapter.scan({ projectRoot: process.cwd(), sourceFiles });

  console.log(`CAPILOT scan complete`);
  console.log(`Framework: ${result.framework ?? 'unknown'}`);
  console.log(`Files scanned: ${result.filesScanned}`);
  console.log(`Endpoints found: ${result.endpoints.length}`);
  console.log(`Warnings: ${result.warnings.length}`);
  return { config, result };
}

program
  .command('scan')
  .description('Scan source files and discover API routes.')
  .action(async () => {
    await runScan();
  });

program
  .command('generate')
  .description('Generate OpenAPI and Markdown documentation.')
  .action(async () => {
    const { config, result } = await runScan();
    const outputDirectory = resolve(config.output?.directory ?? './docs/api');
    await mkdir(outputDirectory, { recursive: true });

    const openapi = generateOpenApi({
      title: config.project.name,
      version: config.project.version,
      ...(config.project.description !== undefined
        ? { description: config.project.description }
        : {}),
      endpoints: result.endpoints,
    });

    const formats = config.output?.formats ?? ['openapi', 'markdown'];
    if (formats.includes('openapi')) {
      const issues = validateOpenApi(openapi);
      const errors = issues.filter((issue) => issue.severity === 'error');
      if (errors.length) {
        throw new Error(
          `Generated OpenAPI document is invalid:\n${errors.map((issue) => `- ${issue.code} at ${issue.path}: ${issue.message}`).join('\n')}`,
        );
      }
      await writeFile(
        resolve(outputDirectory, 'openapi.json'),
        `${JSON.stringify(openapi, null, 2)}\n`,
      );
    }
    if (formats.includes('markdown')) {
      await writeFile(
        resolve(outputDirectory, 'README.md'),
        generateMarkdown(config.project.name, result.endpoints),
      );
    }
    console.log(`Documentation written to ${outputDirectory}`);
  });

program
  .command('validate')
  .description('Validate an OpenAPI 3.1 JSON document.')
  .option('-f, --file <path>', 'OpenAPI JSON file', './docs/api/openapi.json')
  .action(async (options: { file: string }) => {
    const document = JSON.parse(await readFile(resolve(options.file), 'utf8')) as unknown;
    const issues = validateOpenApi(document);
    if (issues.length) {
      for (const issue of issues) {
        const prefix = issue.severity === 'error' ? 'ERROR' : 'WARNING';
        console.error(`${prefix} ${issue.code} ${issue.path}: ${issue.message}`);
      }
    }
    const errors = issues.filter((issue) => issue.severity === 'error');
    if (errors.length) throw new Error(`OpenAPI validation failed with ${errors.length} error(s).`);
    console.log(
      `OpenAPI validation passed${issues.length ? ` with ${issues.length} warning(s)` : ''}.`,
    );
  });

program
  .command('preview')
  .description('Create a local HTML preview of an OpenAPI 3.1 JSON document.')
  .option('-f, --file <path>', 'OpenAPI JSON file', './docs/api/openapi.json')
  .option('-o, --output <path>', 'HTML output file', './docs/api/preview.html')
  .option('-r, --renderer <renderer>', 'Preview renderer: swagger or redoc', 'swagger')
  .action(async (options: { file: string; output: string; renderer: string }) => {
    if (options.renderer !== 'swagger' && options.renderer !== 'redoc') {
      throw new Error('Renderer must be either "swagger" or "redoc".');
    }
    const document = JSON.parse(await readFile(resolve(options.file), 'utf8')) as unknown;
    const issues = validateOpenApi(document);
    const errors = issues.filter((issue) => issue.severity === 'error');
    if (errors.length) {
      throw new Error(
        `Cannot preview invalid OpenAPI document:\n${errors.map((issue) => `- ${issue.code} at ${issue.path}: ${issue.message}`).join('\n')}`,
      );
    }
    const outputPath = resolve(options.output);
    await mkdir(resolve(outputPath, '..'), { recursive: true });
    await writeFile(outputPath, generateOpenApiPreviewHtml(document, options.renderer));
    console.log(`OpenAPI preview written to ${outputPath} (${options.renderer}).`);
  });

await program.parseAsync(process.argv);
