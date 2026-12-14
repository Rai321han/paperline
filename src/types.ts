export type ThemePreference =
  | "system"
  | "light"
  | "dark"
  | "catppuccin-latte"
  | "catppuccin-frappe"
  | "catppuccin-macchiato"
  | "catppuccin-mocha"
  | "tokyo-night"
  | "tokyo-night-storm"
  | "tokyo-night-light"
  | "gruvbox-dark"
  | "gruvbox-light";
export type ThemeName = Exclude<ThemePreference, "system">;
export type ResolvedTheme = "light" | "dark";

export type FontFamily = "system" | "inter" | "serif" | "bengali" | "mono";

export interface Preferences {
  theme: ThemePreference;
  fontSize: number;
  lineHeight: number;
  contentWidth: number;
  sidebarVisible: boolean;
  fontFamily: FontFamily;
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
