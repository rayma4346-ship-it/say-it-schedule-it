/** Filled in at build time from the GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET environment variables (GitHub secrets). */
declare const __GOOGLE_CLIENT_ID__: string;
declare const __GOOGLE_CLIENT_SECRET__: string;

export const BUILT_IN_GOOGLE = {
  clientId: typeof __GOOGLE_CLIENT_ID__ === 'string' ? __GOOGLE_CLIENT_ID__ : '',
  clientSecret: typeof __GOOGLE_CLIENT_SECRET__ === 'string' ? __GOOGLE_CLIENT_SECRET__ : '',
};

export function googleConfig(override?: { googleClientId?: string; googleClientSecret?: string }): { clientId: string; clientSecret: string } | null {
  const clientId = override?.googleClientId?.trim() || BUILT_IN_GOOGLE.clientId;
  const clientSecret = override?.googleClientSecret?.trim() || BUILT_IN_GOOGLE.clientSecret;
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}
