import {
  registerDecorator,
  type ValidationArguments,
  type ValidationOptions,
} from 'class-validator';

export const MAX_RICH_TEXT_BYTES = 256 * 1024; // 256 KiB
export const MAX_RICH_TEXT_DEPTH = 20;
export const MAX_RICH_TEXT_NODES = 5_000;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getChildrenArray(node: Record<string, unknown>): unknown[] | null {
  if (Array.isArray(node.content)) return node.content;
  if (Array.isArray(node.children)) return node.children;
  if (Array.isArray(node.blocks)) return node.blocks;
  return null;
}

export function validateRichTextDocument(value: unknown): string | null {
  if (!isPlainObject(value)) {
    return 'Body must be a Rich Text JSON object.';
  }

  if (typeof value.type !== 'string' || value.type.trim().length === 0) {
    return 'Rich Text body must include a non-empty string "type" field (e.g. "doc").';
  }

  const rootChildren = getChildrenArray(value);
  if (!rootChildren) {
    return 'Rich Text body must include a "content", "children", or "blocks" array.';
  }

  let serializedBytes: number;
  try {
    serializedBytes = Buffer.byteLength(JSON.stringify(value), 'utf8');
  } catch {
    return 'Rich Text body must be serializable JSON.';
  }

  if (serializedBytes > MAX_RICH_TEXT_BYTES) {
    return `Rich Text body exceeds the ${MAX_RICH_TEXT_BYTES} byte limit.`;
  }

  let nodeCount = 0;
  const walk = (node: unknown, depth: number): string | null => {
    if (depth > MAX_RICH_TEXT_DEPTH) {
      return `Rich Text body exceeds maximum nesting depth of ${MAX_RICH_TEXT_DEPTH}.`;
    }
    if (!isPlainObject(node)) {
      return 'Every Rich Text node must be a JSON object.';
    }
    nodeCount += 1;
    if (nodeCount > MAX_RICH_TEXT_NODES) {
      return `Rich Text body exceeds maximum node count of ${MAX_RICH_TEXT_NODES}.`;
    }
    if (typeof node.type !== 'string' || node.type.trim().length === 0) {
      return 'Every Rich Text node must have a non-empty string "type".';
    }
    if (node.text !== undefined && typeof node.text !== 'string') {
      return 'Rich Text node "text" must be a string.';
    }
    if (node.marks !== undefined) {
      if (!Array.isArray(node.marks)) {
        return 'Rich Text node "marks" must be an array.';
      }
      for (const mark of node.marks) {
        if (
          !isPlainObject(mark) ||
          typeof mark.type !== 'string' ||
          !mark.type.trim()
        ) {
          return 'Every Rich Text mark must be an object with a string "type".';
        }
      }
    }
    if (node.attrs !== undefined && !isPlainObject(node.attrs)) {
      return 'Rich Text node "attrs" must be a JSON object.';
    }

    const children = getChildrenArray(node);
    if (node.content !== undefined && !Array.isArray(node.content)) {
      return 'Rich Text node "content" must be an array.';
    }
    if (node.children !== undefined && !Array.isArray(node.children)) {
      return 'Rich Text node "children" must be an array.';
    }
    if (node.blocks !== undefined && !Array.isArray(node.blocks)) {
      return 'Rich Text node "blocks" must be an array.';
    }

    if (children) {
      for (const child of children) {
        const err = walk(child, depth + 1);
        if (err) return err;
      }
    }
    return null;
  };

  return walk(value, 0);
}

export function IsRichTextJson(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isRichTextJson',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate(value: unknown) {
          return validateRichTextDocument(value) === null;
        },
        defaultMessage(args: ValidationArguments) {
          return (
            validateRichTextDocument(args.value) ??
            `${args.property} must be a valid Rich Text JSON document.`
          );
        },
      },
    });
  };
}
