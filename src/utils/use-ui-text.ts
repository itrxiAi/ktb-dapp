'use client';

import { useMemo } from 'react';
import { useMessages } from 'next-intl';
import { createUiTextTranslator } from './ui-text-shared';

/**
 * gettext-style UI translator for the reference-site copy.
 *
 * The Traditional Chinese source string is the lookup key in messages/*.json
 * under the `ui` namespace. Entries are stored as source/text pairs because
 * next-intl does not allow dots in message keys.
 */
export function useUiText() {
  const messages = useMessages() as { ui?: unknown };
  return useMemo(() => createUiTextTranslator(messages.ui), [messages.ui]);
}
