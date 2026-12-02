import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ExpressAdapter } from './index.js';

const temporaryDirectories: string[] = [];

async function createProject(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'capilot-express-'));
  temporaryDirectories.push(root);
  for (const [name, content] of Object.entries(files)) {
    const path = join(root, name);
    await mkdir(join(path, '..'), { recursive: true });
    await writeFile(path, content, 'utf8');
  }
  return root;
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

describe('ExpressAdapter', () => {
  it('detects direct routes and normalizes path parameters', async () => {
    const root = await createProject({
      'src/app.ts': `import express from 'express';\nconst app = express();\napp.get('/health', handler);\napp.post('/users/:userId', handler);`,
    });
    const result = await new ExpressAdapter().scan({
      projectRoot: root,
      sourceFiles: [join(root, 'src/app.ts')],
    });
    expect(result.endpoints.map(({ method, path }) => [method, path])).toEqual([
      ['GET', '/health'],
      ['POST', '/users/{userId}'],
    ]);
    expect(result.endpoints[1]?.parameters[0]).toMatchObject({
      name: 'userId',
      in: 'path',
      required: true,
    });
  });

  it('expands mounted and nested routers with their prefixes', async () => {
    const root = await createProject({
      'src/app.ts': `import express from 'express';\nconst app = express();\nconst api = express.Router();\nconst users = express.Router();\napp.use('/api', api);\napi.use('/users', users);\nusers.get('/:id', handler);`,
    });
    const result = await new ExpressAdapter().scan({
      projectRoot: root,
      sourceFiles: [join(root, 'src/app.ts')],
    });
    expect(result.endpoints.map(({ path }) => path)).toEqual(['/api/users/{id}']);
  });

  it('supports app.route(path).method(handler)', async () => {
    const root = await createProject({
      'src/app.ts': `import express from 'express';\nconst app = express();\napp.route('/accounts').get(handler).post(handler);`,
    });
    const result = await new ExpressAdapter().scan({
      projectRoot: root,
      sourceFiles: [join(root, 'src/app.ts')],
    });
    expect(result.endpoints.map(({ method, path }) => [method, path])).toEqual([
      ['GET', '/accounts'],
      ['POST', '/accounts'],
    ]);
  });

  it('attaches TypeScript Request and Response schemas to endpoint metadata', async () => {
    const root = await createProject({
      'src/app.ts': `
        import express, { Request, Response } from 'express';
        const app = express();
        interface Params { userId: number }
        interface CreateUserBody { email: string; age?: number }
        interface SearchQuery { page: number; active?: boolean }
        interface UserResponse { id: string; email: string }
        app.post('/users/:userId', (req: Request<Params, UserResponse, CreateUserBody, SearchQuery>, res: Response<UserResponse>) => res.json({ id: '1', email: req.body.email }));
      `,
    });
    const result = await new ExpressAdapter().scan({
      projectRoot: root,
      sourceFiles: [join(root, 'src/app.ts')],
    });
    const endpoint = result.endpoints[0]!;
    expect(endpoint.parameters.find((parameter) => parameter.name === 'userId')?.schema).toEqual({
      type: 'number',
    });
    expect(endpoint.parameters.find((parameter) => parameter.name === 'page')).toMatchObject({
      in: 'query',
      required: true,
      schema: { type: 'number' },
    });
    expect(endpoint.parameters.find((parameter) => parameter.name === 'active')).toMatchObject({
      in: 'query',
      required: false,
      schema: { type: 'boolean' },
    });
    expect(endpoint.requestBody).toMatchObject({
      content: {
        'application/json': {
          schema: {
            type: 'object',
            required: ['email'],
            properties: { email: { type: 'string' }, age: { type: 'number' } },
          },
        },
      },
    });
    expect(endpoint.responses[0]?.content).toMatchObject({
      'application/json': { schema: { type: 'object', required: ['id', 'email'] } },
    });
  });

  it('attaches a Zod schema when a handler statically calls schema.parse(req.body)', async () => {
    const root = await createProject({
      'src/app.ts': `
        import express from 'express';
        import { z } from 'zod';
        const app = express();
        const CreateUserSchema = z.object({ email: z.string().email(), age: z.number().optional() });
        app.post('/users', (req, res) => { const body = CreateUserSchema.parse(req.body); return res.json(body); });
      `,
    });
    const result = await new ExpressAdapter().scan({
      projectRoot: root,
      sourceFiles: [join(root, 'src/app.ts')],
    });
    expect(result.endpoints[0]?.requestBody).toMatchObject({
      content: {
        'application/json': {
          schema: {
            type: 'object',
            required: ['email'],
            properties: {
              email: { type: 'string', format: 'email' },
              age: { type: 'number', 'x-capilot-optional': true },
            },
          },
        },
      },
    });
  });

  it('skips dynamic paths with an explicit warning', async () => {
    const root = await createProject({
      'src/app.ts': `import express from 'express';\nconst app = express();\nconst path = '/dynamic';\napp.get(path, handler);`,
    });
    const result = await new ExpressAdapter().scan({
      projectRoot: root,
      sourceFiles: [join(root, 'src/app.ts')],
    });
    expect(result.endpoints).toHaveLength(0);
    expect(result.warnings).toContainEqual(
      expect.objectContaining({ code: 'EXPRESS_DYNAMIC_ROUTE' }),
    );
  });
});
