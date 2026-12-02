import type { ApiEndpoint, HttpMethod } from '@capilot/core';

export interface OpenApiDocument {
  openapi: '3.1.0';
  info: { title: string; version: string; description?: string };
  paths: Record<string, Record<string, unknown>>;
  components?: Record<string, unknown>;
}

export interface OpenApiValidationIssue {
  code: string;
  message: string;
  path: string;
  severity: 'error' | 'warning';
}

const HTTP_METHODS = new Set<HttpMethod>([
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'OPTIONS',
  'HEAD',
  'TRACE',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function resolveJsonPointer(document: unknown, ref: string): unknown {
  if (!ref.startsWith('#/')) return undefined;
  const parts = ref
    .slice(2)
    .split('/')
    .map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~'));
  let current: unknown = document;
  for (const part of parts) {
    if (!isRecord(current) || !(part in current)) return undefined;
    current = current[part];
  }
  return current;
}

/** Validate structural OpenAPI 3.1 invariants without rejecting legal circular $refs. */
export function validateOpenApi(document: unknown): OpenApiValidationIssue[] {
  const issues: OpenApiValidationIssue[] = [];
  const add = (
    code: string,
    message: string,
    path: string,
    severity: 'error' | 'warning' = 'error',
  ) => issues.push({ code, message, path, severity });

  if (!isRecord(document)) {
    return [
      {
        code: 'OPENAPI_DOCUMENT_INVALID',
        message: 'OpenAPI document must be an object.',
        path: '$',
        severity: 'error',
      },
    ];
  }
  if (document.openapi !== '3.1.0')
    add('OPENAPI_VERSION_INVALID', 'The document must declare OpenAPI 3.1.0.', '$.openapi');
  if (
    !isRecord(document.info) ||
    typeof document.info.title !== 'string' ||
    !document.info.title.trim() ||
    typeof document.info.version !== 'string' ||
    !document.info.version.trim()
  ) {
    add('OPENAPI_INFO_INVALID', 'info.title and info.version must be non-empty strings.', '$.info');
  }
  if (!isRecord(document.paths))
    add('OPENAPI_PATHS_INVALID', 'paths must be an object.', '$.paths');

  const paths = isRecord(document.paths) ? document.paths : {};
  for (const [route, rawPathItem] of Object.entries(paths)) {
    const pathItemPath = `$.paths[${JSON.stringify(route)}]`;
    if (!route.startsWith('/'))
      add('OPENAPI_PATH_INVALID', 'Path keys must start with /.', pathItemPath);
    if (!isRecord(rawPathItem)) {
      add('OPENAPI_PATH_ITEM_INVALID', 'Path item must be an object.', pathItemPath);
      continue;
    }
    const declaredPathParams = [...route.matchAll(/\{([^{}]+)\}/g)].map((match) => match[1]!);
    for (const [method, rawOperation] of Object.entries(rawPathItem)) {
      if (
        method === 'parameters' ||
        method === 'servers' ||
        method === 'summary' ||
        method === 'description' ||
        method === '$ref'
      )
        continue;
      if (!HTTP_METHODS.has(method.toUpperCase() as HttpMethod)) continue;
      const operationPath = `${pathItemPath}.${method}`;
      if (!isRecord(rawOperation)) {
        add('OPENAPI_OPERATION_INVALID', 'Operation must be an object.', operationPath);
        continue;
      }
      const parameters = Array.isArray(rawOperation.parameters) ? rawOperation.parameters : [];
      const seenPathParams = new Set<string>();
      parameters.forEach((parameter, index) => {
        const parameterPath = `${operationPath}.parameters[${index}]`;
        if (!isRecord(parameter)) {
          add('OPENAPI_PARAMETER_INVALID', 'Parameter must be an object.', parameterPath);
          return;
        }
        if (!['path', 'query', 'header', 'cookie'].includes(String(parameter.in))) {
          add(
            'OPENAPI_PARAMETER_LOCATION_INVALID',
            'Parameter in must be path, query, header, or cookie.',
            `${parameterPath}.in`,
          );
        }
        if (typeof parameter.name !== 'string' || !parameter.name.trim()) {
          add(
            'OPENAPI_PARAMETER_NAME_INVALID',
            'Parameter name must be a non-empty string.',
            `${parameterPath}.name`,
          );
        }
        if (parameter.in === 'path') {
          if (typeof parameter.name !== 'string') {
            add(
              'OPENAPI_PATH_PARAMETER_NAME_INVALID',
              'Path parameter must have a name.',
              parameterPath,
            );
            return;
          }
          seenPathParams.add(parameter.name);
          if (parameter.required !== true)
            add(
              'OPENAPI_PATH_PARAMETER_REQUIRED',
              'Path parameters must set required: true.',
              `${parameterPath}.required`,
            );
        }
      });
      for (const name of declaredPathParams) {
        if (!seenPathParams.has(name))
          add(
            'OPENAPI_PATH_PARAMETER_MISSING',
            `Path parameter "${name}" is not declared on this operation.`,
            `${operationPath}.parameters`,
          );
      }
      for (const name of seenPathParams) {
        if (!declaredPathParams.includes(name))
          add(
            'OPENAPI_PATH_PARAMETER_UNUSED',
            `Path parameter "${name}" is not present in the path template.`,
            `${operationPath}.parameters`,
          );
      }
      if (!isRecord(rawOperation.responses) || Object.keys(rawOperation.responses).length === 0) {
        add(
          'OPENAPI_RESPONSES_REQUIRED',
          'Every operation must define at least one response.',
          `${operationPath}.responses`,
        );
      } else {
        for (const [status, response] of Object.entries(rawOperation.responses)) {
          if (!/^([1-5](\d{2}|XX)|default)$/.test(status))
            add(
              'OPENAPI_RESPONSE_STATUS_INVALID',
              `Invalid response status key "${status}".`,
              `${operationPath}.responses.${status}`,
            );
          if (
            !isRecord(response) ||
            typeof response.description !== 'string' ||
            !response.description.trim()
          ) {
            add(
              'OPENAPI_RESPONSE_INVALID',
              'Each response must be an object with a non-empty description.',
              `${operationPath}.responses.${status}`,
            );
          } else if (
            response.content !== undefined &&
            (!isRecord(response.content) || Object.keys(response.content).length === 0)
          ) {
            add(
              'OPENAPI_RESPONSE_CONTENT_INVALID',
              'Response content must be a non-empty media-type object when provided.',
              `${operationPath}.responses.${status}.content`,
            );
          }
        }
      }
      if (rawOperation.requestBody !== undefined) {
        if (!isRecord(rawOperation.requestBody)) {
          add(
            'OPENAPI_REQUEST_BODY_INVALID',
            'requestBody must be an object or a Reference Object.',
            `${operationPath}.requestBody`,
          );
        } else if (
          rawOperation.requestBody.$ref === undefined &&
          (!isRecord(rawOperation.requestBody.content) ||
            Object.keys(rawOperation.requestBody.content).length === 0)
        ) {
          add(
            'OPENAPI_REQUEST_BODY_CONTENT_REQUIRED',
            'A request body must define at least one media type in content.',
            `${operationPath}.requestBody.content`,
          );
        }
      }
    }
  }

  // Local references must resolve. Cycles are legal in OpenAPI/JSON Schema and are not errors.
  const visitRefs = (value: unknown, path: string, seen = new Set<object>()): void => {
    if (Array.isArray(value)) {
      value.forEach((entry, index) => visitRefs(entry, `${path}[${index}]`, seen));
      return;
    }
    if (!isRecord(value) || seen.has(value)) return;
    seen.add(value);
    if (
      typeof value.$ref === 'string' &&
      value.$ref.startsWith('#/') &&
      resolveJsonPointer(document, value.$ref) === undefined
    ) {
      add('OPENAPI_REF_UNRESOLVED', `Reference "${value.$ref}" does not resolve.`, `${path}.$ref`);
    }
    for (const [key, child] of Object.entries(value)) visitRefs(child, `${path}.${key}`, seen);
    seen.delete(value);
  };
  visitRefs(document, '$');
  return issues;
}

export function generateOpenApi(input: {
  title: string;
  version: string;
  description?: string;
  endpoints: ApiEndpoint[];
}): OpenApiDocument {
  const paths: OpenApiDocument['paths'] = {};

  for (const endpoint of input.endpoints) {
    const pathItem = (paths[endpoint.path] ??= {});
    const operation: Record<string, unknown> = {
      operationId: endpoint.operationId ?? endpoint.id.replace(/[^A-Za-z0-9_]/g, '_'),
      tags: [...endpoint.tags],
      parameters: endpoint.parameters.map((parameter) => ({
        name: parameter.name,
        in: parameter.in,
        required: parameter.in === 'path' ? true : parameter.required,
        ...(parameter.description ? { description: parameter.description } : {}),
        schema: parameter.schema ?? { type: 'string' },
      })),
      responses: Object.fromEntries(
        (endpoint.responses.length
          ? endpoint.responses
          : [{ statusCode: '200', description: 'Successful response' }]
        ).map((response) => [
          response.statusCode,
          {
            description: response.description || 'Response',
            ...(response.content ? { content: response.content } : {}),
          },
        ]),
      ),
    };

    if (endpoint.summary) operation.summary = endpoint.summary;
    if (endpoint.description) operation.description = endpoint.description;
    if (endpoint.requestBody) operation.requestBody = endpoint.requestBody;
    if (endpoint.security.length) operation.security = endpoint.security;

    pathItem[endpoint.method.toLowerCase()] = operation;
  }

  const sortedPaths = Object.fromEntries(
    Object.entries(paths)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([path, item]) => [
        path,
        Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))),
      ]),
  );

  return {
    openapi: '3.1.0',
    info: {
      title: input.title,
      version: input.version,
      ...(input.description ? { description: input.description } : {}),
    },
    paths: sortedPaths,
  };
}

export { generateOpenApiPreviewHtml } from './preview.js';
export type { OpenApiPreviewRenderer } from './preview.js';
