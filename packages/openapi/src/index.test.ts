import { describe, expect, it } from 'vitest';
import { generateOpenApi, validateOpenApi } from './index.js';
import type { ApiEndpoint } from '@capilot/core';

const endpoint: ApiEndpoint = {
  id: 'users:create',
  method: 'POST',
  path: '/users/{userId}',
  tags: ['users'],
  parameters: [
    { name: 'userId', in: 'path', required: false, schema: { type: 'integer' } },
    { name: 'page', in: 'query', required: true, schema: { type: 'number' } },
  ],
  requestBody: {
    required: true,
    content: {
      'application/json': {
        schema: { type: 'object', required: ['email'], properties: { email: { type: 'string' } } },
      },
    },
  },
  responses: [
    {
      statusCode: '200',
      description: 'Successful response',
      content: {
        'application/json': { schema: { type: 'object', properties: { id: { type: 'string' } } } },
      },
    },
  ],
  security: [],
  source: { file: 'src/users.ts', line: 1 },
  confidence: 'medium',
};

describe('generateOpenApi', () => {
  it('preserves inferred parameters, request body and response schemas', () => {
    const document = generateOpenApi({
      title: 'Test API',
      version: '1.0.0',
      endpoints: [endpoint],
    });
    const operation = document.paths['/users/{userId}']?.post as Record<string, any>;
    expect(operation.parameters).toEqual([
      { name: 'userId', in: 'path', required: true, schema: { type: 'integer' } },
      { name: 'page', in: 'query', required: true, schema: { type: 'number' } },
    ]);
    expect(operation.requestBody).toEqual(endpoint.requestBody);
    expect(operation.responses['200'].content).toEqual(endpoint.responses[0]?.content);
    expect(validateOpenApi(document)).toEqual([]);
  });

  it('supplies a default success response when an endpoint has none', () => {
    const document = generateOpenApi({
      title: 'API',
      version: '1.0.0',
      endpoints: [{ ...endpoint, responses: [] }],
    });
    expect((document.paths['/users/{userId}']?.post as any).responses).toEqual({
      '200': { description: 'Successful response' },
    });
    expect(validateOpenApi(document)).toEqual([]);
  });

  it('reports missing path parameters and unresolved local references', () => {
    const issues = validateOpenApi({
      openapi: '3.1.0',
      info: { title: 'API', version: '1.0.0' },
      paths: {
        '/users/{id}': {
          get: {
            parameters: [],
            responses: {
              '200': {
                description: 'OK',
                content: {
                  'application/json': {
                    schema: { $ref: '#/components/schemas/Missing' },
                  },
                },
              },
            },
          },
        },
      },
      components: { schemas: {} },
    });
    expect(issues.map((issue) => issue.code)).toContain('OPENAPI_PATH_PARAMETER_MISSING');
    expect(issues.map((issue) => issue.code)).toContain('OPENAPI_REF_UNRESOLVED');
  });

  it('accepts valid circular schema references', () => {
    const document = {
      openapi: '3.1.0',
      info: { title: 'API', version: '1.0.0' },
      paths: {},
      components: {
        schemas: {
          Node: { type: 'object', properties: { child: { $ref: '#/components/schemas/Node' } } },
        },
      },
    };
    expect(validateOpenApi(document)).toEqual([]);
  });

  it('generates deterministic path and method ordering', () => {
    const first = generateOpenApi({
      title: 'API',
      version: '1.0.0',
      endpoints: [endpoint, { ...endpoint, id: 'health', path: '/health', method: 'GET' }],
    });
    const second = generateOpenApi({
      title: 'API',
      version: '1.0.0',
      endpoints: [{ ...endpoint, id: 'health', path: '/health', method: 'GET' }, endpoint],
    });
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
  });
});
