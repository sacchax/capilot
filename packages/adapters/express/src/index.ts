import ts from 'typescript';
import {
  normalizePath,
  type AdapterContext,
  type ApiEndpoint,
  type FrameworkAdapter,
  type HttpMethod,
  type ScanResult,
  type ScanWarning,
} from '@capilot/core';
import { readFile } from 'node:fs/promises';
import { analyzeSourceSchemas, type JsonSchema, type SchemaWarning } from '@capilot/schema';
import { relative } from 'node:path';

type RouteRecord = {
  receiver: string;
  method: HttpMethod;
  path: string;
  node: ts.Node;
  order: number;
  sourceFile: ts.SourceFile;
  file: string;
  handlers: ts.Expression[];
  sourceText: string;
};
type MountRecord = {
  receiver: string;
  prefix: string;
  child: string;
  node: ts.Node;
  sourceFile: ts.SourceFile;
  file: string;
};
type FileModel = {
  routers: Set<string>;
  routes: RouteRecord[];
  mounts: MountRecord[];
  warnings: ScanWarning[];
};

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

function staticString(node: ts.Expression | undefined): string | undefined {
  if (!node) return undefined;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  return undefined;
}

function identifierName(node: ts.Expression | undefined): string | undefined {
  return node && ts.isIdentifier(node) ? node.text : undefined;
}

function propertyCall(node: ts.CallExpression): { receiver: string; method: string } | undefined {
  if (!ts.isPropertyAccessExpression(node.expression)) return undefined;
  const receiver = identifierName(node.expression.expression);
  return receiver ? { receiver, method: node.expression.name.text.toLowerCase() } : undefined;
}

function findRouteCall(expression: ts.Expression): ts.CallExpression | undefined {
  let current: ts.Expression = expression;
  while (ts.isCallExpression(current)) {
    if (
      ts.isPropertyAccessExpression(current.expression) &&
      current.expression.name.text.toLowerCase() === 'route'
    ) {
      return current;
    }
    if (
      ts.isPropertyAccessExpression(current.expression) &&
      ts.isCallExpression(current.expression.expression)
    ) {
      current = current.expression.expression;
      continue;
    }
    return undefined;
  }
  return undefined;
}

function methodFromName(name: string): HttpMethod | undefined {
  const method = name.toUpperCase() as HttpMethod;
  return HTTP_METHODS.has(method) ? method : undefined;
}

function joinRoutePath(prefix: string, route: string): string {
  const joined = `/${[prefix, route]
    .filter(Boolean)
    .map((part) => part.replace(/^\/+|\/+$/g, ''))
    .filter(Boolean)
    .join('/')}`;
  return normalizePath(joined);
}

function toEndpointPath(route: string): string {
  return normalizePath(route.replace(/:([A-Za-z0-9_]+)/g, '{$1}'));
}

function makeEndpoint(record: RouteRecord, path: string, projectRoot: string): ApiEndpoint {
  const { line, character } = record.sourceFile.getLineAndCharacterOfPosition(
    record.node.getStart(record.sourceFile),
  );
  const normalizedPath = toEndpointPath(path);
  const endpointId = `${record.method.toLowerCase()}-${
    normalizedPath
      .replace(/[{}\/]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || 'root'
  }`;
  return {
    id: `${relative(projectRoot, record.file)}:${line + 1}:${endpointId}`,
    method: record.method,
    path: normalizedPath,
    tags: [],
    parameters: [...path.matchAll(/:([A-Za-z0-9_]+)/g)].map((match) => ({
      name: match[1]!,
      in: 'path' as const,
      required: true,
      schema: { type: 'string' },
    })),
    responses: [{ statusCode: '200', description: 'Successful response' }],
    security: [],
    source: { file: relative(projectRoot, record.file), line: line + 1, column: character + 1 },
    confidence: 'medium',
  };
}

function isRouterFactory(expression: ts.Expression): boolean {
  if (!ts.isCallExpression(expression)) return false;
  if (ts.isPropertyAccessExpression(expression.expression)) {
    return expression.expression.name.text === 'Router';
  }
  return ts.isIdentifier(expression.expression) && expression.expression.text === 'Router';
}

function isExpressFactory(expression: ts.Expression): boolean {
  return (
    ts.isCallExpression(expression) &&
    ts.isIdentifier(expression.expression) &&
    expression.expression.text === 'express'
  );
}

function analyzeFile(sourceFile: ts.SourceFile, file: string): FileModel {
  const model: FileModel = { routers: new Set(), routes: [], mounts: [], warnings: [] };

  // Discover app/router variables and simple aliases before reading route calls.
  const discover = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const name = node.name.text;
      if (isRouterFactory(node.initializer) || isExpressFactory(node.initializer))
        model.routers.add(name);
      else if (ts.isIdentifier(node.initializer) && model.routers.has(node.initializer.text))
        model.routers.add(name);
    }
    ts.forEachChild(node, discover);
  };
  discover(sourceFile);

  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) {
      const call = propertyCall(node);
      if (call && model.routers.has(call.receiver)) {
        if (call.method === 'route') {
          const path = staticString(node.arguments[0]);
          if (path === undefined)
            model.warnings.push({
              code: 'EXPRESS_DYNAMIC_ROUTE',
              message: 'Skipped an Express route with a non-static path.',
            });
        } else if (call.method === 'use') {
          const args = node.arguments;
          let prefix = '';
          if (args.length > 0 && staticString(args[0]) !== undefined)
            prefix = staticString(args[0])!;
          const childExpression = args.find(
            (argument, index) =>
              (prefix ? index > 0 : true) &&
              ts.isIdentifier(argument) &&
              model.routers.has(argument.text),
          );
          const child = identifierName(childExpression);
          if (child && model.routers.has(child)) {
            model.mounts.push({ receiver: call.receiver, prefix, child, node, sourceFile, file });
          } else if (
            args.length > 0 &&
            (ts.isIdentifier(args[0]!) || (args.length > 1 && ts.isIdentifier(args[1]!)))
          ) {
            // Middleware functions are intentionally ignored; only known router mounts are followed.
          }
        } else {
          const method = methodFromName(call.method);
          if (method) {
            const path = staticString(node.arguments[0]);
            if (path !== undefined)
              model.routes.push({
                receiver: call.receiver,
                method,
                path,
                node,
                order: ts.isPropertyAccessExpression(node.expression)
                  ? node.expression.name.getStart(sourceFile)
                  : node.getStart(sourceFile),
                sourceFile,
                file,
                handlers: [...node.arguments].slice(1),
                sourceText: sourceFile.text,
              });
            else
              model.warnings.push({
                code: 'EXPRESS_DYNAMIC_ROUTE',
                message: 'Skipped an Express route with a non-static path.',
              });
          }
        }
      }

      // app.route('/path').get(handler) and router.route('/path').post(handler)
      if (ts.isPropertyAccessExpression(node.expression)) {
        const routeCall = findRouteCall(node.expression.expression);
        const base = routeCall ? propertyCall(routeCall) : undefined;
        const method = methodFromName(node.expression.name.text.toLowerCase());
        if (
          routeCall &&
          base &&
          model.routers.has(base.receiver) &&
          base.method === 'route' &&
          method
        ) {
          const path = staticString(routeCall.arguments[0]);
          if (path !== undefined)
            model.routes.push({
              receiver: base.receiver,
              method,
              path,
              node,
              order: node.expression.name.getStart(sourceFile),
              sourceFile,
              file,
              handlers: [...node.arguments],
              sourceText: sourceFile.text,
            });
          else
            model.warnings.push({
              code: 'EXPRESS_DYNAMIC_ROUTE',
              message: 'Skipped an Express route with a non-static path.',
            });
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return model;
}

function schemaForType(
  type: ts.TypeNode | undefined,
  schemas: Map<string, JsonSchema>,
): JsonSchema | undefined {
  if (!type || !ts.isTypeReferenceNode(type)) return undefined;
  const name = type.typeName.getText();
  return schemas.get(name.split('.').at(-1)!);
}

function objectProperties(schema: JsonSchema | undefined): Record<string, JsonSchema> {
  if (
    !schema ||
    schema.type !== 'object' ||
    !schema.properties ||
    typeof schema.properties !== 'object'
  )
    return {};
  return schema.properties as Record<string, JsonSchema>;
}

function applyRequestMetadata(
  endpoint: ApiEndpoint,
  record: RouteRecord,
  relatedSources: Array<{ fileName: string; sourceText: string }>,
): ScanWarning[] {
  const analysis = analyzeSourceSchemas(record.sourceText, {
    fileName: record.file,
    relatedSources: relatedSources.filter((source) => source.fileName !== record.file),
  });
  const schemas = new Map<string, JsonSchema>(
    analysis.schemas.map((entry): [string, JsonSchema] => [entry.name, entry.schema]),
  );
  const warnings: SchemaWarning[] = analysis.warnings;
  const handlers = record.handlers;
  const sourceFile = record.sourceFile;
  const requestTypeIndexes = { params: 0, response: 1, body: 2, query: 3 } as const;

  const applyRequestGeneric = (typeNode: ts.TypeNode | undefined): void => {
    if (!typeNode || !ts.isTypeReferenceNode(typeNode)) return;
    const typeName = typeNode.typeName.getText(sourceFile).split('.').at(-1);
    const args = typeNode.typeArguments ?? [];
    if (typeName === 'Request') {
      const paramsSchema = schemaForType(args[requestTypeIndexes.params], schemas);
      const bodySchema = schemaForType(args[requestTypeIndexes.body], schemas);
      const querySchema = schemaForType(args[requestTypeIndexes.query], schemas);
      const paramProperties = objectProperties(paramsSchema);
      const queryProperties = objectProperties(querySchema);
      endpoint.parameters = endpoint.parameters.map((parameter) => ({
        ...parameter,
        ...(parameter.in === 'path' && paramProperties[parameter.name]
          ? { schema: paramProperties[parameter.name] }
          : {}),
      }));
      for (const [name, schema] of Object.entries(queryProperties)) {
        endpoint.parameters.push({
          name,
          in: 'query',
          required: Array.isArray(querySchema?.required) && querySchema.required.includes(name),
          schema,
        });
      }
      if (bodySchema)
        endpoint.requestBody = {
          required: true,
          content: { 'application/json': { schema: bodySchema } },
        };
      const responseSchema = schemaForType(args[requestTypeIndexes.response], schemas);
      if (responseSchema)
        endpoint.responses = endpoint.responses.map((response) => ({
          ...response,
          content: { 'application/json': { schema: responseSchema } },
        }));
    } else if (typeName === 'RequestHandler') {
      const paramsSchema = schemaForType(args[0], schemas);
      const responseSchema = schemaForType(args[1], schemas);
      const bodySchema = schemaForType(args[2], schemas);
      const querySchema = schemaForType(args[3], schemas);
      const paramProperties = objectProperties(paramsSchema);
      const queryProperties = objectProperties(querySchema);
      endpoint.parameters = endpoint.parameters.map((parameter) => ({
        ...parameter,
        ...(parameter.in === 'path' && paramProperties[parameter.name]
          ? { schema: paramProperties[parameter.name] }
          : {}),
      }));
      for (const [name, schema] of Object.entries(queryProperties)) {
        endpoint.parameters.push({
          name,
          in: 'query',
          required: Array.isArray(querySchema?.required) && querySchema.required.includes(name),
          schema,
        });
      }
      if (bodySchema)
        endpoint.requestBody = {
          required: true,
          content: { 'application/json': { schema: bodySchema } },
        };
      if (responseSchema)
        endpoint.responses = endpoint.responses.map((response) => ({
          ...response,
          content: { 'application/json': { schema: responseSchema } },
        }));
    }
  };

  const findVariableType = (name: string): ts.TypeNode | undefined => {
    let found: ts.TypeNode | undefined;
    const visit = (node: ts.Node): void => {
      if (
        ts.isVariableDeclaration(node) &&
        ts.isIdentifier(node.name) &&
        node.name.text === name &&
        node.type
      )
        found = node.type;
      if (!found) ts.forEachChild(node, visit);
    };
    visit(sourceFile);
    return found;
  };

  const visitHandler = (handler: ts.Expression): void => {
    if (ts.isIdentifier(handler)) {
      applyRequestGeneric(findVariableType(handler.text));
      return;
    }
    const visit = (node: ts.Node): void => {
      if (
        (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) &&
        node.parameters.length > 0
      ) {
        const requestParameter = node.parameters[0]!;
        applyRequestGeneric(requestParameter.type);
        if (node.parameters[1]?.type && ts.isTypeReferenceNode(node.parameters[1].type)) {
          const responseType = node.parameters[1].type;
          if (responseType.typeName.getText(sourceFile).split('.').at(-1) === 'Response') {
            const responseSchema = schemaForType(responseType.typeArguments?.[0], schemas);
            if (responseSchema)
              endpoint.responses = endpoint.responses.map((response) => ({
                ...response,
                content: { 'application/json': { schema: responseSchema } },
              }));
          }
        }
      }
      // Recognize static Zod validation such as CreateUserSchema.parse(req.body).
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === 'parse'
      ) {
        const schemaName = ts.isIdentifier(node.expression.expression)
          ? node.expression.expression.text
          : undefined;
        const argument = node.arguments[0];
        if (
          schemaName &&
          argument &&
          ts.isPropertyAccessExpression(argument) &&
          argument.name.text === 'body'
        ) {
          const schema = schemas.get(schemaName);
          if (schema)
            endpoint.requestBody = { required: true, content: { 'application/json': { schema } } };
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(handler);
  };

  for (const handler of handlers) visitHandler(handler);
  return warnings.map((warning) => ({
    code: warning.code,
    message: warning.message,
    source: endpoint.source,
  }));
}

export class ExpressAdapter implements FrameworkAdapter {
  readonly name = 'express';

  canHandle(context: AdapterContext): boolean {
    return context.sourceFiles.length > 0;
  }

  async scan(context: AdapterContext): Promise<ScanResult> {
    const models: FileModel[] = [];
    const sourceTexts: Array<{ fileName: string; sourceText: string }> = [];
    for (const file of context.sourceFiles) {
      const sourceText = await readFile(file, 'utf8');
      sourceTexts.push({ fileName: file, sourceText });
      const sourceFile = ts.createSourceFile(file, sourceText, ts.ScriptTarget.Latest, true);
      models.push(analyzeFile(sourceFile, file));
    }

    const endpoints: ApiEndpoint[] = [];
    const warnings: ScanResult['warnings'] = models.flatMap((model) => model.warnings);
    // The AST visitor encounters the outermost call in a chain first. For
    // `app.route('/x').get(...).post(...)`, that means `post` is visited
    // before `get`. Restore source order so emitted endpoints are stable and
    // match the order in which methods are declared in the source file.
    const routeRecords = models
      .flatMap((model) => model.routes)
      .sort((a, b) => {
        const fileOrder = a.file.localeCompare(b.file);
        if (fileOrder !== 0) return fileOrder;
        return a.order - b.order;
      });
    const mountRecords = models.flatMap((model) => model.mounts);
    const routesByReceiver = new Map<string, RouteRecord[]>();
    for (const route of routeRecords) {
      const key = `${route.file}::${route.receiver}`;
      routesByReceiver.set(key, [...(routesByReceiver.get(key) ?? []), route]);
    }

    const mountsByReceiver = new Map<string, MountRecord[]>();
    for (const mount of mountRecords) {
      const key = `${mount.file}::${mount.receiver}`;
      mountsByReceiver.set(key, [...(mountsByReceiver.get(key) ?? []), mount]);
    }

    const emitted = new Set<string>();
    const expand = (
      file: string,
      receiver: string,
      prefix: string,
      ancestry: Set<string>,
    ): void => {
      const key = `${file}::${receiver}`;
      if (ancestry.has(key)) {
        warnings.push({
          code: 'EXPRESS_ROUTER_CYCLE',
          message: `Detected a circular Express router mount involving "${receiver}".`,
        });
        return;
      }
      const nextAncestry = new Set(ancestry).add(key);
      for (const route of routesByReceiver.get(key) ?? []) {
        const endpoint = makeEndpoint(
          route,
          joinRoutePath(prefix, route.path),
          context.projectRoot,
        );
        warnings.push(...applyRequestMetadata(endpoint, route, sourceTexts));
        if (!emitted.has(endpoint.id)) {
          emitted.add(endpoint.id);
          endpoints.push(endpoint);
        }
      }
      for (const mount of mountsByReceiver.get(key) ?? []) {
        expand(mount.file, mount.child, joinRoutePath(prefix, mount.prefix), nextAncestry);
      }
    };

    // A mounted router is expanded through its parent, not emitted as an extra root.
    const mountedRouters = new Set(mountRecords.map((mount) => `${mount.file}::${mount.child}`));
    for (let index = 0; index < models.length; index += 1) {
      const model = models[index]!;
      const file = context.sourceFiles[index]!;
      for (const receiver of model.routers) {
        if (!mountedRouters.has(`${file}::${receiver}`)) expand(file, receiver, '', new Set());
      }
    }

    return { framework: this.name, filesScanned: context.sourceFiles.length, endpoints, warnings };
  }
}
