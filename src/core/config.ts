/** The Claude model used for parsing. Fast and inexpensive; change it here only. */
export const MODEL = 'claude-haiku-5-5';

/**
 * The model for planning conversations and reading syllabi.
 * Haiku keeps costs low; 'claude-sonnet-5-5' gives more careful planning advice at roughly 20x the price.
 */
export const CHAT_MODEL = 'claude-haiku-5-5';

/** Must match `appId` in electron-builder.yml so Windows notifications are attributed correctly. */
export const APP_ID = 'com.sayitscheduleit.app';
export const APP_NAME = 'Say It, Schedule It';

export const MAX_INPUT_CHARS = 8000;
