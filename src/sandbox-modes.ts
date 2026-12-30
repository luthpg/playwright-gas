import type { GasContainerType } from './types.js';

const BASE_TOKENS = [
  'allow-same-origin',
  'allow-forms',
  'allow-scripts',
  'allow-popups',
  'allow-downloads',
  'allow-modals',
  'allow-popups-to-escape-sandbox',
] as const;

export function getSandboxAttribute(container: GasContainerType): string {
  if (container === 'webapp') {
    return [...BASE_TOKENS, 'allow-top-navigation-by-user-activation'].join(
      ' ',
    );
  }
  return BASE_TOKENS.join(' ');
}
