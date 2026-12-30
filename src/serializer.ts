import { types } from 'node:util';
import type { ReturnDateBehavior } from './types.js';

export class GasSerializationError extends Error {
  readonly path: string;
  readonly reason: string;

  constructor(path: string, reason: string) {
    super(`GasSerializationError at ${path}: ${reason}`);
    this.name = 'GasSerializationError';
    this.path = path;
    this.reason = reason;
  }
}

export interface SerializeReturnOptions {
  onReturnDate?: ReturnDateBehavior;
}

const NULLIFY_SIGNAL = Symbol('NULLIFY_RETURN_VALUE');

function setOwnProperty(
  target: Record<string, unknown>,
  key: string,
  value: unknown,
): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function serializeNode(
  value: unknown,
  path: string,
  onReturnDate: ReturnDateBehavior,
  seen: Set<object>,
): unknown {
  if (value === null || value === undefined) {
    return null;
  }

  const valueType = typeof value;

  if (valueType === 'boolean' || valueType === 'string') {
    return value;
  }

  if (valueType === 'number') {
    if (Number.isNaN(value) || !Number.isFinite(value as number)) {
      return null;
    }
    return Object.is(value, -0) ? 0 : value;
  }

  if (valueType === 'bigint') {
    // Verified on live GAS: server-side BigInt return values auto-cast to string.
    return value.toString();
  }

  if (valueType === 'function' || valueType === 'symbol') {
    if (onReturnDate === 'nullify') {
      return NULLIFY_SIGNAL;
    }
    throw new GasSerializationError(
      path,
      `Unsupported return value type "${valueType}"`,
    );
  }

  if (types.isDate(value)) {
    if (onReturnDate === 'nullify') {
      return NULLIFY_SIGNAL;
    }
    throw new GasSerializationError(
      path,
      'Date instance cannot be returned from google.script.run. Convert it to an ISO string or Unix timestamp.',
    );
  }

  if (
    types.isAnyArrayBuffer(value) ||
    (typeof ArrayBuffer !== 'undefined' && ArrayBuffer.isView(value))
  ) {
    if (onReturnDate === 'nullify') {
      return NULLIFY_SIGNAL;
    }
    throw new GasSerializationError(
      path,
      'Binary buffer or TypedArray cannot be returned from google.script.run. Convert it to number[] or a base64 string.',
    );
  }

  if (types.isMap(value) || types.isSet(value) || types.isRegExp(value)) {
    // Verified on live GAS: Map, Set, and RegExp degrade to empty plain objects.
    return {};
  }

  if (typeof value === 'object') {
    if (seen.has(value)) {
      throw new GasSerializationError(path, 'Circular reference detected');
    }
    seen.add(value);

    try {
      if (Array.isArray(value)) {
        const result: unknown[] = [];
        for (let i = 0; i < value.length; i++) {
          const elem = serializeNode(
            value[i],
            `${path}[${i}]`,
            onReturnDate,
            seen,
          );
          if (elem === NULLIFY_SIGNAL) {
            return NULLIFY_SIGNAL;
          }
          result.push(elem);
        }
        return result;
      }

      const result: Record<string, unknown> = {};
      for (const [key, propValue] of Object.entries(value)) {
        const serializedProp = serializeNode(
          propValue,
          `${path}.${key}`,
          onReturnDate,
          seen,
        );
        if (serializedProp === NULLIFY_SIGNAL) {
          return NULLIFY_SIGNAL;
        }
        // Verified on live GAS: Server -> Client preserves keys with undefined values as null.
        setOwnProperty(result, key, serializedProp);
      }
      return result;
    } finally {
      seen.delete(value);
    }
  }

  return null;
}

/**
 * Validates and clones a server handler's return value according to GAS google.script.run rules.
 */
export function serializeReturnValue(
  value: unknown,
  options: SerializeReturnOptions = {},
): unknown {
  const onReturnDate = options.onReturnDate ?? 'throw';
  const result = serializeNode(value, '$', onReturnDate, new Set());
  if (result === NULLIFY_SIGNAL) {
    return null;
  }
  return result;
}
