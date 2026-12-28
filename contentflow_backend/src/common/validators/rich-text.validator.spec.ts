import { describe, expect, it } from 'vitest';
import {
  MAX_RICH_TEXT_BYTES,
  MAX_RICH_TEXT_DEPTH,
  validateRichTextDocument,
} from './rich-text.validator.js';

describe('validateRichTextDocument', () => {
  it('accepts valid ProseMirror/TipTap style rich text documents', () => {
    expect(
      validateRichTextDocument({
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Breaking news update',
                marks: [{ type: 'bold' }],
              },
            ],
          },
        ],
      }),
    ).toBeNull();
  });

  it('rejects non-objects, missing type, or missing content array', () => {
    expect(validateRichTextDocument('plain text')).not.toBeNull();
    expect(validateRichTextDocument([])).not.toBeNull();
    expect(validateRichTextDocument({ type: 'doc' })).not.toBeNull();
    expect(validateRichTextDocument({ content: [] })).not.toBeNull();
  });

  it('rejects malformed child nodes and excessive nesting depth', () => {
    expect(
      validateRichTextDocument({
        type: 'doc',
        content: [{ type: 'text', text: 123 }],
      }),
    ).not.toBeNull();

    let nested: Record<string, unknown> = { type: 'text', text: 'leaf' };
    for (let i = 0; i <= MAX_RICH_TEXT_DEPTH + 1; i++) {
      nested = { type: 'group', content: [nested] };
    }
    expect(validateRichTextDocument(nested)).toMatch(/depth/i);
  });

  it('rejects oversized rich text payloads', () => {
    const huge = 'a'.repeat(MAX_RICH_TEXT_BYTES + 100);
    expect(
      validateRichTextDocument({
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: huge }] },
        ],
      }),
    ).toMatch(/limit/i);
  });
});
