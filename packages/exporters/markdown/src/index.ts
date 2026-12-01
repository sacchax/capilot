import type { ApiEndpoint } from '@capilot/core';

export function generateMarkdown(title: string, endpoints: ApiEndpoint[]): string {
  const sections = endpoints.map((endpoint) => {
    const lines = [
      `## ${endpoint.method} ${endpoint.path}`,
      '',
      endpoint.summary ?? 'No summary provided.',
      '',
      '### Responses',
      '',
      ...endpoint.responses.map(
        (response) => `- **${response.statusCode}** — ${response.description}`,
      ),
      '',
      `> Source: \`${endpoint.source.file}${endpoint.source.line ? `:${endpoint.source.line}` : ''}\``,
    ];
    return lines.join('\n');
  });

  return [`# ${title}`, '', ...sections].join('\n\n').trimEnd() + '\n';
}
