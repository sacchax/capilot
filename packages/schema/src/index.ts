import ts from 'typescript';

export type JsonSchema = Record<string, unknown>;
export interface SchemaWarning {
  code: string;
  message: string;
  schema?: string;
}
export interface AnalyzedSchema {
  name: string;
  kind: 'typescript' | 'zod';
  schema: JsonSchema;
}
export interface SchemaAnalysisResult {
  schemas: AnalyzedSchema[];
  warnings: SchemaWarning[];
}
export interface RelatedSource {
  fileName: string;
  sourceText: string;
}
export interface AnalyzeSchemaOptions {
  fileName?: string;
  relatedSources?: RelatedSource[];
}

type TypeContext = {
  sourceFile: ts.SourceFile;
  declarations: Map<string, ts.TypeAliasDeclaration | ts.InterfaceDeclaration | ts.EnumDeclaration>;
  resolving: Set<string>;
  warnings: SchemaWarning[];
};

const unsupported = (name: string, warnings: SchemaWarning[], detail: string): JsonSchema => {
  warnings.push({
    code: 'SCHEMA_UNSUPPORTED_TYPE',
    schema: name,
    message: `Could not fully analyze ${name}: ${detail}`,
  });
  return {};
};

function literalValue(node: ts.Expression): string | number | boolean | null | undefined {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (node.kind === ts.SyntaxKind.NullKeyword) return null;
  return undefined;
}

function typeToSchema(
  node: ts.TypeNode | undefined,
  context: TypeContext,
  owner: string,
): JsonSchema {
  if (!node) return unsupported(owner, context.warnings, 'missing type annotation');
  if (ts.isParenthesizedTypeNode(node)) return typeToSchema(node.type, context, owner);
  if (node.kind === ts.SyntaxKind.StringKeyword) return { type: 'string' };
  if (node.kind === ts.SyntaxKind.NumberKeyword) return { type: 'number' };
  if (node.kind === ts.SyntaxKind.BooleanKeyword) return { type: 'boolean' };
  if (node.kind === ts.SyntaxKind.NullKeyword) return { type: 'null' };
  if (node.kind === ts.SyntaxKind.AnyKeyword || node.kind === ts.SyntaxKind.UnknownKeyword)
    return {};
  if (node.kind === ts.SyntaxKind.VoidKeyword || node.kind === ts.SyntaxKind.NeverKeyword)
    return {};
  if (ts.isArrayTypeNode(node))
    return { type: 'array', items: typeToSchema(node.elementType, context, owner) };
  if (ts.isTupleTypeNode(node))
    return {
      type: 'array',
      prefixItems: node.elements.map((element) =>
        typeToSchema(ts.isNamedTupleMember(element) ? element.type : element, context, owner),
      ),
      minItems: node.elements.length,
      maxItems: node.elements.length,
    };
  if (ts.isUnionTypeNode(node)) {
    const variants = node.types.map((type) => typeToSchema(type, context, owner));
    const literals = node.types.map((type) =>
      ts.isLiteralTypeNode(type) ? literalValue(type.literal as ts.Expression) : undefined,
    );
    if (literals.every((value) => value !== undefined)) return { enum: literals };
    return { anyOf: variants };
  }
  if (ts.isIntersectionTypeNode(node))
    return { allOf: node.types.map((type) => typeToSchema(type, context, owner)) };
  if (ts.isLiteralTypeNode(node)) {
    const value = literalValue(node.literal as ts.Expression);
    if (value === null) return { type: 'null' };
    if (value !== undefined) return { const: value, type: typeof value };
  }
  if (ts.isTypeLiteralNode(node)) return membersToObjectSchema(node.members, context, owner);
  if (ts.isTypeReferenceNode(node)) {
    const name = node.typeName.getText().split('.').at(-1)!;
    if (name === 'Record' && node.typeArguments?.length === 2)
      return {
        type: 'object',
        additionalProperties: typeToSchema(node.typeArguments[1], context, owner),
      };
    if (name === 'Partial' && node.typeArguments?.[0]) {
      const schema = typeToSchema(node.typeArguments[0], context, owner);
      if (schema.type === 'object' && schema.properties && typeof schema.properties === 'object')
        return { ...schema, required: [] };
    }
    if (name === 'Pick' && node.typeArguments?.length === 2) {
      const base = typeToSchema(node.typeArguments[0], context, owner);
      const keys = node.typeArguments[1]!;
      if (base.properties && ts.isUnionTypeNode(keys)) {
        const selected = keys.types
          .map((entry) =>
            ts.isLiteralTypeNode(entry) ? literalValue(entry.literal as ts.Expression) : undefined,
          )
          .filter((entry): entry is string => typeof entry === 'string');
        const properties = base.properties as Record<string, unknown>;
        return {
          type: 'object',
          properties: Object.fromEntries(
            selected.filter((key) => key in properties).map((key) => [key, properties[key]]),
          ),
          required: (Array.isArray(base.required) ? base.required : []).filter((key) =>
            selected.includes(String(key)),
          ),
        };
      }
    }
    if (name === 'Omit' && node.typeArguments?.length === 2) {
      const base = typeToSchema(node.typeArguments[0], context, owner);
      const keys = node.typeArguments[1]!;
      if (base.properties && ts.isUnionTypeNode(keys)) {
        const omitted = keys.types.map((entry) =>
          ts.isLiteralTypeNode(entry) ? literalValue(entry.literal as ts.Expression) : undefined,
        );
        const properties = Object.fromEntries(
          Object.entries(base.properties as Record<string, unknown>).filter(
            ([key]) => !omitted.includes(key),
          ),
        );
        return {
          type: 'object',
          properties,
          required: (Array.isArray(base.required) ? base.required : []).filter(
            (key) => !omitted.includes(key),
          ),
        };
      }
    }
    const declaration = context.declarations.get(name);
    if (declaration) {
      if (context.resolving.has(name))
        return unsupported(owner, context.warnings, `recursive type reference "${name}"`);
      context.resolving.add(name);
      let schema: JsonSchema;
      if (ts.isInterfaceDeclaration(declaration))
        schema = membersToObjectSchema(declaration.members, context, name);
      else if (ts.isEnumDeclaration(declaration))
        schema = {
          type: 'string',
          enum: declaration.members.map((member) =>
            member.initializer
              ? literalValue(member.initializer)
              : member.name.getText().replace(/^['"]|['"]$/g, ''),
          ),
        };
      else schema = typeToSchema(declaration.type, context, name);
      context.resolving.delete(name);
      return schema;
    }
    if (name === 'Date') return { type: 'string', format: 'date-time' };
    if (name === 'Buffer' || name === 'Uint8Array') return { type: 'string', format: 'binary' };
    return unsupported(owner, context.warnings, `unresolved type reference "${name}"`);
  }
  return unsupported(owner, context.warnings, `syntax "${node.getText()}"`);
}

function membersToObjectSchema(
  members: ts.NodeArray<ts.TypeElement>,
  context: TypeContext,
  owner: string,
): JsonSchema {
  const properties: Record<string, JsonSchema> = {};
  const required: string[] = [];
  for (const member of members) {
    if (!ts.isPropertySignature(member) || !member.type) continue;
    const name =
      member.name && (ts.isIdentifier(member.name) || ts.isStringLiteral(member.name))
        ? member.name.text
        : undefined;
    if (!name) continue;
    properties[name] = typeToSchema(member.type, context, `${owner}.${name}`);
    if (!member.questionToken) required.push(name);
  }
  return { type: 'object', properties, ...(required.length ? { required } : {}) };
}

function zodCall(
  node: ts.Expression,
): { method: string; args: readonly ts.Expression[] } | undefined {
  if (!ts.isCallExpression(node)) return undefined;
  if (!ts.isPropertyAccessExpression(node.expression)) return undefined;
  return { method: node.expression.name.text, args: node.arguments };
}

function zodSchema(
  node: ts.Expression,
  warnings: SchemaWarning[],
  name: string,
  seen = new Set<ts.Node>(),
): JsonSchema {
  if (seen.has(node)) return unsupported(name, warnings, 'recursive Zod schema expression');
  seen.add(node);
  const call = zodCall(node);
  if (!call) return unsupported(name, warnings, `unsupported Zod expression "${node.getText()}"`);
  const { method, args } = call;
  const first = args[0];
  const receiver =
    ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)
      ? node.expression.expression
      : undefined;
  const chainMethods = new Set([
    'optional',
    'nullable',
    'nullish',
    'default',
    'min',
    'gt',
    'max',
    'lt',
    'email',
    'url',
    'uuid',
    'int',
    'positive',
    'nonnegative',
    'strict',
    'strip',
    'passthrough',
    'describe',
    'meta',
    'brand',
    'readonly',
    'catch',
  ]);
  const childExpression =
    chainMethods.has(method) && receiver && ts.isCallExpression(receiver) ? receiver : first;
  const child = (): JsonSchema =>
    childExpression ? zodSchema(childExpression, warnings, name, new Set(seen)) : {};
  switch (method) {
    case 'string':
      return { type: 'string' };
    case 'number':
      return { type: 'number' };
    case 'boolean':
      return { type: 'boolean' };
    case 'date':
      return { type: 'string', format: 'date-time' };
    case 'literal': {
      const value = first ? literalValue(first) : undefined;
      return value === undefined
        ? unsupported(name, warnings, 'non-literal z.literal value')
        : { const: value, type: value === null ? 'null' : typeof value };
    }
    case 'enum': {
      if (!first || !ts.isArrayLiteralExpression(first))
        return unsupported(name, warnings, 'z.enum requires a static array');
      const values = first.elements.map((element) => literalValue(element as ts.Expression));
      if (values.some((value) => value === undefined))
        return unsupported(name, warnings, 'z.enum contains a non-static value');
      return { type: 'string', enum: values };
    }
    case 'nativeEnum':
      return unsupported(name, warnings, 'z.nativeEnum requires symbol resolution');
    case 'array':
      return { type: 'array', items: child() };
    case 'object': {
      if (!first || !ts.isObjectLiteralExpression(first))
        return unsupported(name, warnings, 'z.object shape must be a static object literal');
      const properties: Record<string, JsonSchema> = {};
      const required: string[] = [];
      for (const property of first.properties) {
        if (!ts.isPropertyAssignment(property)) continue;
        const key =
          ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)
            ? property.name.text
            : undefined;
        if (!key) continue;
        properties[key] = zodSchema(property.initializer, warnings, `${name}.${key}`);
        if (!isZodOptional(property.initializer)) required.push(key);
      }
      return { type: 'object', properties, ...(required.length ? { required } : {}) };
    }
    case 'optional':
      return { ...child(), 'x-capilot-optional': true };
    case 'strict':
    case 'strip':
    case 'passthrough':
    case 'describe':
    case 'meta':
    case 'brand':
    case 'readonly':
    case 'catch':
      return child();
    case 'nullable':
      return { anyOf: [child(), { type: 'null' }] };
    case 'nullish':
      return { anyOf: [child(), { type: 'null' }], 'x-capilot-optional': true };
    case 'default': {
      const value = first ? literalValue(first) : undefined;
      return {
        ...child(),
        ...(first ? { default: value !== undefined ? value : first.getText() } : {}),
        'x-capilot-optional': true,
      };
    }
    case 'min':
    case 'gt':
      return {
        ...child(),
        ...(first && typeof literalValue(first) === 'number'
          ? { [child().type === 'string' ? 'minLength' : 'minimum']: literalValue(first) }
          : {}),
      };
    case 'max':
    case 'lt':
      return {
        ...child(),
        ...(first && typeof literalValue(first) === 'number'
          ? { [child().type === 'string' ? 'maxLength' : 'maximum']: literalValue(first) }
          : {}),
      };
    case 'email':
      return { ...child(), format: 'email' };
    case 'url':
      return { ...child(), format: 'uri' };
    case 'uuid':
      return { ...child(), format: 'uuid' };
    case 'int':
      return { ...child(), type: 'integer' };
    case 'positive':
      return { ...child(), exclusiveMinimum: 0 };
    case 'nonnegative':
      return { ...child(), minimum: 0 };
    case 'union': {
      if (!first || !ts.isArrayLiteralExpression(first))
        return unsupported(name, warnings, 'z.union requires a static schema array');
      return {
        anyOf: first.elements.map((entry) => zodSchema(entry as ts.Expression, warnings, name)),
      };
    }
    case 'record':
      return {
        type: 'object',
        additionalProperties: first ? zodSchema(args[1] ?? first, warnings, name) : {},
      };
    default:
      return unsupported(name, warnings, `unsupported Zod method ".${method}()"`);
  }
}

function isZodExpression(expression: ts.Expression): boolean {
  let current = expression;
  while (
    ts.isCallExpression(current) &&
    ts.isPropertyAccessExpression(current.expression) &&
    ts.isCallExpression(current.expression.expression)
  ) {
    current = current.expression.expression;
  }
  return (
    ts.isCallExpression(current) &&
    ts.isPropertyAccessExpression(current.expression) &&
    ts.isIdentifier(current.expression.expression) &&
    current.expression.expression.text === 'z'
  );
}

function isZodOptional(expression: ts.Expression): boolean {
  let current = expression;
  while (ts.isCallExpression(current) && ts.isPropertyAccessExpression(current.expression)) {
    const method = current.expression.name.text;
    if (method === 'optional' || method === 'nullish' || method === 'default') return true;
    current = current.expression.expression;
  }
  return false;
}

export function analyzeSourceSchemas(
  sourceText: string,
  options: AnalyzeSchemaOptions = {},
): SchemaAnalysisResult {
  const fileName = options.fileName ?? 'source.ts';
  const allSources = [
    { fileName, sourceText },
    ...(options.relatedSources ?? []).filter((source) => source.fileName !== fileName),
  ];
  const sourceFiles = allSources.map((source) =>
    ts.createSourceFile(source.fileName, source.sourceText, ts.ScriptTarget.Latest, true),
  );
  const sourceFile = sourceFiles[0]!;
  const declarations = new Map<
    string,
    ts.TypeAliasDeclaration | ts.InterfaceDeclaration | ts.EnumDeclaration
  >();
  const declarationByFile = new Map<
    string,
    Map<string, ts.TypeAliasDeclaration | ts.InterfaceDeclaration | ts.EnumDeclaration>
  >();
  const warnings: SchemaWarning[] = [];
  const schemas: AnalyzedSchema[] = [];
  const zodVariables = new Map<string, ts.Expression>();
  const zodByFile = new Map<string, Map<string, ts.Expression>>();
  const normalizePath = (fileName: string): string =>
    ts.sys.resolvePath(fileName).replace(/\\/g, '/');
  const stripModuleExtension = (fileName: string): string =>
    fileName.replace(/\.(?:tsx?|mts|cts|jsx?|mjs|cjs)$/, '');
  const sourceByPath = new Map(
    allSources.map((source, index) => [normalizePath(source.fileName), sourceFiles[index]!]),
  );
  const sourceByExtensionlessPath = new Map(
    [...sourceByPath.entries()].map(([path, file]) => [stripModuleExtension(path), file]),
  );
  const resolveImport = (specifier: string, containingFile: string): ts.SourceFile | undefined => {
    // First resolve against the in-memory source set. This is essential for callers
    // that provide relatedSources without creating those files on disk.
    if (specifier.startsWith('.')) {
      const normalizedContainingFile = normalizePath(containingFile);
      const containingDirectory = normalizedContainingFile.slice(
        0,
        normalizedContainingFile.lastIndexOf('/'),
      );
      const candidate = normalizePath(`${containingDirectory}/${specifier}`);
      const direct =
        sourceByPath.get(candidate) ??
        sourceByExtensionlessPath.get(stripModuleExtension(candidate));
      if (direct) return direct;
    }

    // Fall back to TypeScript's resolver for normal on-disk project files.
    const resolved = ts.resolveModuleName(
      specifier,
      containingFile,
      {
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        allowImportingTsExtensions: true,
      },
      ts.sys,
    ).resolvedModule?.resolvedFileName;
    if (!resolved) return undefined;
    const normalized = normalizePath(resolved);
    return (
      sourceByPath.get(normalized) ??
      sourceByExtensionlessPath.get(stripModuleExtension(normalized))
    );
  };
  for (const current of sourceFiles) {
    const localDeclarations = new Map<
      string,
      ts.TypeAliasDeclaration | ts.InterfaceDeclaration | ts.EnumDeclaration
    >();
    const localZod = new Map<string, ts.Expression>();
    for (const statement of current.statements) {
      if (
        ts.isTypeAliasDeclaration(statement) ||
        ts.isInterfaceDeclaration(statement) ||
        ts.isEnumDeclaration(statement)
      ) {
        localDeclarations.set(statement.name.text, statement);
        if (!declarations.has(statement.name.text))
          declarations.set(statement.name.text, statement);
      }
      if (ts.isVariableStatement(statement)) {
        for (const declaration of statement.declarationList.declarations) {
          if (
            ts.isIdentifier(declaration.name) &&
            declaration.initializer &&
            isZodExpression(declaration.initializer)
          ) {
            localZod.set(declaration.name.text, declaration.initializer);
            if (!zodVariables.has(declaration.name.text))
              zodVariables.set(declaration.name.text, declaration.initializer);
          }
        }
      }
    }
    declarationByFile.set(current.fileName, localDeclarations);
    zodByFile.set(current.fileName, localZod);
  }
  // Resolve named imports against the supplied source set; modules are never executed.
  for (const current of sourceFiles) {
    for (const statement of current.statements) {
      if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier))
        continue;
      const target = resolveImport(statement.moduleSpecifier.text, current.fileName);
      if (
        !target ||
        !statement.importClause?.namedBindings ||
        !ts.isNamedImports(statement.importClause.namedBindings)
      )
        continue;
      const targetDeclarations = declarationByFile.get(target.fileName);
      const targetZod = zodByFile.get(target.fileName);
      for (const element of statement.importClause.namedBindings.elements) {
        const importedName = (element.propertyName ?? element.name).text;
        const localName = element.name.text;
        const declaration = targetDeclarations?.get(importedName);
        if (declaration) {
          declarationByFile.get(current.fileName)?.set(localName, declaration);
          if (!declarations.has(localName)) declarations.set(localName, declaration);
        }
        const zod = targetZod?.get(importedName);
        if (zod) {
          zodByFile.get(current.fileName)?.set(localName, zod);
          if (!zodVariables.has(localName)) zodVariables.set(localName, zod);
        }
      }
    }
  }
  const context: TypeContext = { sourceFile, declarations, resolving: new Set(), warnings };
  for (const [name, declaration] of declarations) {
    if (ts.isEnumDeclaration(declaration)) {
      const values = declaration.members.map((member) =>
        member.initializer
          ? literalValue(member.initializer)
          : member.name.getText(sourceFile).replace(/^['\"]|['\"]$/g, ''),
      );
      const schema = {
        type: values.every((value) => typeof value === 'number') ? 'integer' : 'string',
        enum: values,
      };
      schemas.push({ name, kind: 'typescript', schema });
    } else if (ts.isInterfaceDeclaration(declaration)) {
      schemas.push({
        name,
        kind: 'typescript',
        schema: membersToObjectSchema(declaration.members, context, name),
      });
    } else if (!(
      ts.isTypeReferenceNode(declaration.type) &&
      declaration.type.getText(sourceFile).startsWith('z.infer<')
    )) {
      schemas.push({
        name,
        kind: 'typescript',
        schema: typeToSchema(declaration.type, context, name),
      });
    }
  }
  for (const [name, expression] of zodVariables)
    schemas.push({ name, kind: 'zod', schema: zodSchema(expression, warnings, name) });
  const byName = new Map(schemas.map((schema) => [schema.name, schema]));
  for (const statement of sourceFile.statements) {
    if (!ts.isTypeAliasDeclaration(statement) || !ts.isTypeReferenceNode(statement.type)) continue;
    const text = statement.type.getText(sourceFile);
    const match = /^z\.infer<typeof\s+([A-Za-z_$][\w$]*)>$/.exec(text);
    if (match) {
      const inferred = byName.get(match[1]!);
      if (inferred)
        schemas.push({ name: statement.name.text, kind: 'zod', schema: inferred.schema });
      else
        warnings.push({
          code: 'ZOD_INFER_UNRESOLVED',
          schema: statement.name.text,
          message: `Could not resolve z.infer target "${match[1]}".`,
        });
    }
  }
  return { schemas, warnings };
}

export function toOpenApiSchema(schema: JsonSchema): JsonSchema {
  const convert = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(convert);
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([key]) => key !== 'x-capilot-optional')
        .map(([key, nested]) => [key, convert(nested)]),
    );
  };
  return convert(schema) as JsonSchema;
}
