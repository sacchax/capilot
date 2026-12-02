import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { discoverSourceFiles } from '@capilot/parser';
import { ExpressAdapter } from '@capilot/adapter-express';
import { generateOpenApi, generateOpenApiPreviewHtml, validateOpenApi } from '@capilot/openapi';
import { generateMarkdown } from '@capilot/exporter-markdown';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const fixtureRoot = resolve(projectRoot, 'examples/express-api');
const outputDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    outputDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

describe('CAPILOT Express end-to-end fixture', () => {
  it('discovers routes, extracts schemas, generates valid OpenAPI and documentation previews', async () => {
    const sourceFiles = await discoverSourceFiles({
      root: resolve(fixtureRoot, 'src'),
      include: ['**/*.ts'],
    });
    expect(sourceFiles).toHaveLength(1);

    const scan = await new ExpressAdapter().scan({ projectRoot: fixtureRoot, sourceFiles });
    expect(scan.framework).toBe('express');
    expect(scan.filesScanned).toBe(1);
    expect(scan.endpoints).toHaveLength(3);

    const getUser = scan.endpoints.find(
      (endpoint) => endpoint.method === 'GET' && endpoint.path === '/users/{id}',
    );
    expect(getUser).toBeDefined();
    expect(getUser?.parameters).toContainEqual(
      expect.objectContaining({
        name: 'id',
        in: 'path',
        required: true,
        schema: { type: 'string' },
      }),
    );
    const getUserResponse = getUser?.responses[0]?.content?.['application/json'] as
      { schema?: unknown } | undefined;
    expect(getUserResponse?.schema).toMatchObject({
      type: 'object',
      properties: { id: { type: 'string' }, name: { type: 'string' }, email: { type: 'string' } },
    });

    const createUser = scan.endpoints.find(
      (endpoint) => endpoint.method === 'POST' && endpoint.path === '/users',
    );
    expect(createUser?.requestBody).toMatchObject({
      required: true,
      content: {
        'application/json': {
          schema: {
            type: 'object',
            properties: { name: { type: 'string' }, email: { type: 'string', format: 'email' } },
            required: ['name', 'email'],
          },
        },
      },
    });

    const openapi = generateOpenApi({
      title: 'CAPILOT Express Fixture',
      version: '1.0.0',
      endpoints: scan.endpoints,
    });
    const errors = validateOpenApi(openapi).filter((issue) => issue.severity === 'error');
    expect(errors).toEqual([]);
    expect(openapi.openapi).toBe('3.1.0');
    expect(openapi.paths['/users/{id}']).toBeDefined();
    expect(openapi.paths['/users']).toBeDefined();

    const markdown = generateMarkdown('CAPILOT Express Fixture', scan.endpoints);
    expect(markdown).toContain('GET /users/{id}');
    expect(markdown).toContain('POST /users');

    const swaggerHtml = generateOpenApiPreviewHtml(openapi, 'swagger');
    const redocHtml = generateOpenApiPreviewHtml(openapi, 'redoc');
    expect(swaggerHtml).toContain('SwaggerUIBundle');
    expect(swaggerHtml).toContain('CAPILOT Express Fixture');
    expect(redocHtml).toContain('Redoc.init');

    const outputDirectory = await mkdtemp(resolve(tmpdir(), 'capilot-e2e-output-'));
    outputDirectories.push(outputDirectory);
    await writeFile(
      resolve(outputDirectory, 'openapi.json'),
      `${JSON.stringify(openapi, null, 2)}\n`,
    );
    await writeFile(resolve(outputDirectory, 'README.md'), markdown);
    await writeFile(resolve(outputDirectory, 'preview.html'), swaggerHtml);
    expect(
      JSON.parse(await readFile(resolve(outputDirectory, 'openapi.json'), 'utf8')),
    ).toMatchObject({ openapi: '3.1.0' });
    expect(await readFile(resolve(outputDirectory, 'README.md'), 'utf8')).toContain('POST /users');
    expect(await readFile(resolve(outputDirectory, 'preview.html'), 'utf8')).toContain(
      'SwaggerUIBundle',
    );
  });
});
