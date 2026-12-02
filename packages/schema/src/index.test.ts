import { describe, expect, it } from 'vitest';
import { analyzeSourceSchemas, toOpenApiSchema } from './index.js';

describe('analyzeSourceSchemas', () => {
  it('extracts interfaces, nested properties, optional fields, arrays and unions', () => {
    const result = analyzeSourceSchemas(`
      interface Address { city: string; zip?: number }
      export interface User { id: string; active: boolean; address: Address; roles: string[]; status: 'active' | 'disabled' }
      type Search = { q?: string; page: number };
    `);
    const user = result.schemas.find((schema) => schema.name === 'User')!;
    expect(user.schema).toMatchObject({
      type: 'object',
      required: ['id', 'active', 'address', 'roles', 'status'],
      properties: {
        id: { type: 'string' },
        address: {
          type: 'object',
          properties: { city: { type: 'string' }, zip: { type: 'number' } },
          required: ['city'],
        },
        roles: { type: 'array', items: { type: 'string' } },
        status: { enum: ['active', 'disabled'] },
      },
    });
    expect(result.schemas.find((schema) => schema.name === 'Search')?.schema).toMatchObject({
      required: ['page'],
    });
  });

  it('extracts enums, tuples, intersections and utility types', () => {
    const result = analyzeSourceSchemas(`
      enum Role { Admin = 'admin', User = 'user' }
      interface Base { id: string; label: string }
      type Admin = Base & { permissions: string[] };
      type PartialBase = Partial<Base>;
      type Pair = [string, number];
    `);
    expect(result.schemas.find((schema) => schema.name === 'Role')?.schema).toMatchObject({
      enum: ['admin', 'user'],
    });
    expect(result.schemas.find((schema) => schema.name === 'Admin')?.schema).toHaveProperty(
      'allOf',
    );
    expect(result.schemas.find((schema) => schema.name === 'PartialBase')?.schema).toMatchObject({
      type: 'object',
      required: [],
    });
    expect(result.schemas.find((schema) => schema.name === 'Pair')?.schema).toMatchObject({
      type: 'array',
      minItems: 2,
      maxItems: 2,
    });
  });

  it('extracts Zod objects, modifiers, constraints, enums and z.infer aliases', () => {
    const result = analyzeSourceSchemas(`
      import { z } from 'zod';
      export const UserSchema = z.object({
        email: z.string().email(),
        age: z.number().int().min(18),
        nickname: z.string().optional(),
        bio: z.string().nullable(),
        role: z.enum(['admin', 'member']),
        tags: z.array(z.string()),
      });
      export type User = z.infer<typeof UserSchema>;
    `);
    const schema = result.schemas.find((entry) => entry.name === 'UserSchema')!;
    expect(schema.kind).toBe('zod');
    expect(schema.schema).toMatchObject({
      type: 'object',
      required: ['email', 'age', 'bio', 'role', 'tags'],
      properties: {
        email: { type: 'string', format: 'email' },
        age: { type: 'integer', minimum: 18 },
        nickname: { type: 'string', 'x-capilot-optional': true },
        bio: { anyOf: [{ type: 'string' }, { type: 'null' }] },
        role: { enum: ['admin', 'member'] },
        tags: { type: 'array', items: { type: 'string' } },
      },
    });
    expect(result.schemas.find((entry) => entry.name === 'User')?.schema).toEqual(schema.schema);
  });

  it('emits warnings for unsupported or dynamic schema expressions', () => {
    const result = analyzeSourceSchemas(`const Custom = z.custom<MyType>();`);
    expect(result.warnings.length).toBeGreaterThan(0);
  });
});

it('resolves imported TypeScript declarations and Zod schemas across source files', () => {
  const result = analyzeSourceSchemas(
    `
      import type { Account as AccountDto } from '../types.js';
      import { CreateAccountSchema as CreateAccount } from '../schemas.js';
      export type Payload = AccountDto;
      const request = CreateAccount.parse({});
    `,
    {
      fileName: '/workspace/src/routes/accounts.ts',
      relatedSources: [
        {
          fileName: '/workspace/src/types.ts',
          sourceText: `export interface Account { id: string; label?: string; owner: { email: string } }`,
        },
        {
          fileName: '/workspace/src/schemas.ts',
          sourceText: `import { z } from 'zod'; export const CreateAccountSchema = z.object({ name: z.string(), active: z.boolean().optional() });`,
        },
      ],
    },
  );
  expect(result.schemas.find((entry) => entry.name === 'AccountDto')?.schema).toMatchObject({
    type: 'object',
    required: ['id', 'owner'],
    properties: { id: { type: 'string' }, owner: { type: 'object' } },
  });
  expect(result.schemas.find((entry) => entry.name === 'CreateAccount')?.schema).toMatchObject({
    type: 'object',
    required: ['name'],
    properties: { name: { type: 'string' }, active: { type: 'boolean' } },
  });
});

describe('toOpenApiSchema', () => {
  it('removes CAPILOT-only optional metadata recursively', () => {
    expect(
      toOpenApiSchema({
        type: 'object',
        properties: { name: { type: 'string', 'x-capilot-optional': true } },
      }),
    ).toEqual({
      type: 'object',
      properties: { name: { type: 'string' } },
    });
  });
});
