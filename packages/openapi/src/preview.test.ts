import { describe, expect, it } from 'vitest';
import { generateOpenApiPreviewHtml } from './preview.js';

const document = {
  openapi: '3.1.0',
  info: { title: 'Preview API', version: '1.0.0' },
  paths: { '/health': { get: { responses: { '200': { description: 'OK' } } } } },
};

describe('generateOpenApiPreviewHtml', () => {
  it('embeds the OpenAPI document and uses Swagger UI by default', () => {
    const html = generateOpenApiPreviewHtml(document);
    expect(html).toContain('swagger-ui-dist@5.18.2');
    expect(html).toContain('const spec={"openapi":"3.1.0"');
    expect(html).toContain('SwaggerUIBundle({spec');
  });

  it('supports Redoc rendering', () => {
    const html = generateOpenApiPreviewHtml(document, 'redoc');
    expect(html).toContain('redoc@2.1.5');
    expect(html).toContain('Redoc.init(spec');
  });

  it('escapes script-breaking characters in embedded JSON', () => {
    const html = generateOpenApiPreviewHtml({
      ...document,
      info: { title: '</script><script>alert(1)</script>', version: '1' },
    });
    expect(html).not.toContain('</script><script>alert(1)</script>');
    expect(html).toContain('\\u003c/script\\u003e');
  });
});
