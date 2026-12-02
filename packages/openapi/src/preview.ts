export type OpenApiPreviewRenderer = 'swagger' | 'redoc';

function serializeForHtmlScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/** Create a standalone HTML shell with the OpenAPI document embedded locally. Renderer assets load from a pinned CDN. */
export function generateOpenApiPreviewHtml(
  document: unknown,
  renderer: OpenApiPreviewRenderer = 'swagger',
): string {
  const spec = serializeForHtmlScript(document);
  const title =
    typeof document === 'object' &&
    document !== null &&
    'info' in document &&
    typeof (document as { info?: { title?: unknown } }).info?.title === 'string'
      ? (document as { info: { title: string } }).info.title
      : 'API Documentation';
  const safeTitle = title.replace(
    /[&<>"']/g,
    (character) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[character]!,
  );

  if (renderer === 'redoc') {
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${safeTitle}</title>
<style>body{margin:0;padding:0}</style>
<script src="https://cdn.jsdelivr.net/npm/redoc@2.1.5/bundles/redoc.standalone.js"></script>
</head>
<body>
<div id="redoc"></div>
<script>const spec=${spec}; Redoc.init(spec, {}, document.getElementById('redoc'));</script>
</body>
</html>
`;
  }

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${safeTitle}</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.18.2/swagger-ui.css">
<style>body{margin:0}.swagger-ui .topbar{display:none}</style>
</head>
<body>
<div id="swagger-ui"></div>
<script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.18.2/swagger-ui-bundle.js"></script>
<script>const spec=${spec}; SwaggerUIBundle({spec,dom_id:'#swagger-ui',deepLinking:true,presets:[SwaggerUIBundle.presets.apis],layout:'BaseLayout'});</script>
</body>
</html>
`;
}
