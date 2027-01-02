/** The bridge that the Android app adds to the page. Undefined in a browser. */
export interface NativeStatus { notifications: boolean; fullScreen: boolean; exact: boolean; battery: boolean; scheduled: number; syncedAt: number }
interface Bridge {
  sync(): void; signedOut(): void; theme(dark: boolean): void; status(): string; fix(): void;
  /** Opens the phone's share sheet. Added in 1.1. */
  share?(title: string, url: string): void;
  /** Keeps the screen on. Added in 2.2. */
  awake?(on: boolean): void;
}

export const native = () => (typeof window === "undefined" ? undefined : (window as { DayForgeNative?: Bridge }).DayForgeNative);
/** The installed app's version, or undefined in a browser. */
export const appVersion = () => (typeof navigator === "undefined" ? undefined : navigator.userAgent.match(/DayForgeApp\/([\d.]+)/)?.[1]);
