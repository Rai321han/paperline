export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

export type FontFamily = "system" | "inter" | "serif" | "bengali" | "mono";
export type BackgroundMode = "solid" | "translucent" | "transparent";

export interface Preferences {
  theme: ThemePreference;
  fontSize: number;
  lineHeight: number;
  contentWidth: number;
  sidebarVisible: boolean;
  fontFamily: FontFamily;
  backgroundMode: BackgroundMode;
  backgroundOpacity: number;
  blurStrength: number;
}

export interface RecentDocument {
  path: string;
  name: string;
  openedAt: number;
}

export interface DocumentPayload {
  path: string;
  name: string;
  content: string;
  size: number;
  modified: number | null;
}

export interface OutlineEntry {
  id: string;
  text: string;
  level: number;
}

export interface DiagramSource {
  id: string;
  source: string;
}

export type ToastTone = "info" | "error";
