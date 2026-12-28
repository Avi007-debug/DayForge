/** The bridge that the Android app adds to the page. Undefined in a browser. */
export interface NativeStatus { notifications: boolean; fullScreen: boolean; exact: boolean; battery: boolean; scheduled: number; syncedAt: number }
interface Bridge { sync(): void; signedOut(): void; theme(dark: boolean): void; status(): string; fix(): void }

export const native = () => (typeof window === "undefined" ? undefined : (window as { DayForgeNative?: Bridge }).DayForgeNative);
