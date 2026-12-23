import { getMessages } from 'next-intl/server';
import { createUiTextTranslator } from './ui-text-shared';

/** Server-side counterpart of useUiText for server components. */
export async function getUiText() {
  const messages = await getMessages() as { ui?: unknown };
  return createUiTextTranslator(messages.ui);
}
