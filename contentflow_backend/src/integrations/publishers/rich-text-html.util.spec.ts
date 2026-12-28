import { describe, expect, it } from 'vitest';
import {
  assertSafeOutboundUrl,
  richTextToHtml,
  richTextToPlainText,
} from './rich-text-html.util.js';

describe('rich-text-html.util', () => {
  it('converts TipTap JSON safely to escaped HTML and sanitizes links', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { level: 2 },
          content: [{ type: 'text', text: 'Breaking <News>' }],
        },
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Read ', marks: [{ type: 'bold' }] },
            {
              type: 'text',
              text: 'source',
              marks: [{ type: 'link', attrs: { href: 'https://example.com' } }],
            },
            {
              type: 'text',
              text: ' evil',
              marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }],
            },
          ],
        },
      ],
    };

    const html = richTextToHtml(doc);
    expect(html).toContain('<h2>Breaking &lt;News&gt;</h2>');
    expect(html).toContain('<strong>Read </strong>');
    expect(html).toContain('href="https://example.com"');
    expect(html).not.toContain('javascript:');
    expect(richTextToPlainText(doc)).toContain('Breaking <News>');
  });

  it('blocks cloud metadata URLs and non-HTTP protocols', () => {
    expect(() =>
      assertSafeOutboundUrl('http://169.254.169.254/latest/meta-data'),
    ).toThrow('Blocked outbound host');
    expect(() => assertSafeOutboundUrl('file:///etc/passwd')).toThrow(
      'Unsupported URL protocol',
    );
    expect(() =>
      assertSafeOutboundUrl('http://localhost:8080/api', false),
    ).toThrow('Localhost targets are not allowed');
    expect(
      assertSafeOutboundUrl('https://news.example.com/api/posts').hostname,
    ).toBe('news.example.com');
  });
});
