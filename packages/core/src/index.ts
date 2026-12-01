export type HttpMethod =
  | 'GET'
  | 'POST'
  | 'PUT'
  | 'PATCH'
  | 'DELETE'
  | 'OPTIONS'
  | 'HEAD'
  | 'TRACE';

export type Confidence = 'high' | 'medium' | 'low' | 'partial';

export interface SourceLocation {
  file: string;
  line?: number;
  column?: number;
}

export interface ApiParameter {
  name: string;
  in: 'path' | 'query' | 'header' | 'cookie';
  required: boolean;
  description?: string;
  schema?: Record<string, unknown>;
}

export interface ApiResponse {
  statusCode: string;
  description: string;
  content?: Record<string, unknown>;
}

export interface ApiEndpoint {
  id: string;
  method: HttpMethod;
  path: string;
  operationId?: string;
  summary?: string;
  description?: string;
  tags: string[];
  parameters: ApiParameter[];
  requestBody?: Record<string, unknown>;
  responses: ApiResponse[];
  security: Array<Record<string, string[]>>;
  source: SourceLocation;
  confidence: Confidence;
}

export interface ScanWarning {
  code: string;
  message: string;
  source?: SourceLocation;
}

export interface ScanResult {
  framework: string | null;
  filesScanned: number;
  endpoints: ApiEndpoint[];
  warnings: ScanWarning[];
}

export interface AdapterContext {
  projectRoot: string;
  sourceFiles: string[];
}

export interface FrameworkAdapter {
  readonly name: string;
  canHandle(context: AdapterContext): boolean;
  scan(context: AdapterContext): Promise<ScanResult>;
}

export class CapilotError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'CapilotError';
  }
}

export function defineConfig<T extends CapilotConfig>(config: T): T {
  return config;
}

export interface CapilotConfig {
  project: {
    name: string;
    version: string;
    description?: string;
  };
  source: {
    directory: string;
    include?: string[];
    exclude?: string[];
  };
  framework?: 'express' | 'fastify' | 'nestjs' | 'hono' | 'auto';
  output?: {
    directory?: string;
    formats?: Array<'openapi' | 'markdown' | 'postman'>;
  };
}

export function normalizePath(path: string): string {
  const leadingSlash = path.startsWith('/') ? path : `/${path}`;
  if (leadingSlash === '/') return leadingSlash;
  return leadingSlash.replace(/\/+/g, '/').replace(/\/$/, '');
}
