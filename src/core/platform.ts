/**
 * The few things that differ between the desktop app (Electron) and the phone app (Capacitor).
 * Each app calls configurePlatform() once at startup.
 */
export const platform = {
  name: 'desktop' as 'desktop' | 'android' | 'web',
  isOnline: (): boolean => true,
  /** The phone app calls Claude directly from its web view, with the user's own key. */
  browserClient: false,
  /** Test builds only: point Claude calls at a local mock server. */
  anthropicBaseURL: undefined as string | undefined,
  /** Phone only: send a form POST through the native HTTP plugin directly (body as key/value pairs). */
  postForm: undefined as ((url: string, params: Record<string, string>) => Promise<{ status: number; text: string }>) | undefined,
};

export function configurePlatform(p: Partial<typeof platform>): void {
  Object.assign(platform, p);
}
