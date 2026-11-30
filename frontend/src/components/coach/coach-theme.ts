import type { CSSProperties } from "react";
import { themeVariables } from "@/lib/ethereal-appearance";
import { vari8Theme } from "@/lib/vari8-theme";
import { accentControlColors, accentForeground } from "./accent-contrast";
import type { CoachState } from "./model";

export function coachThemeStyle(
  preferences: CoachState["preferences"],
): CSSProperties {
  const theme = themeVariables({
    mode: preferences.mode,
    accent: preferences.accent,
    font: "sans",
  }) as Record<string, string>;
  const actionSurfaces = [
    theme["--v8-surface-navigation"],
    theme["--v8-surface"],
    theme["--v8-surface-raised"],
    theme["--v8-surface-inset"],
  ];
  const actions = accentControlColors(theme["--accent"], actionSurfaces);
  // Light uses the resolver's accent-text role, checked against the full set
  // of light surface tones. Dark keeps its established ink so dark rendering
  // is byte-for-byte unchanged.
  const accentText =
    preferences.mode === "light"
      ? theme["--v8-accent-text"]
      : theme["--accent-ink"];
  // One-declaration accent ink for controls that cannot add a light-only
  // override: dark keeps the 3:1 action accent, light uses the text role.
  const accentInk =
    preferences.mode === "light"
      ? theme["--v8-accent-text"]
      : theme["--accent"];
  return {
    ...vari8Theme({
      mode: preferences.mode,
      accent: preferences.accent,
    }),
    "--cd-accent": theme["--accent"],
    "--cd-accent-text": accentText,
    "--cd-accent-link": accentText,
    "--cd-accent-ink": accentInk,
    "--cd-accent-contrast": theme["--accent-contrast"],
    "--cd-accent-ring": theme["--accent-ring"],
    "--cd-check-glyph": accentForeground(theme["--accent"]),
    "--cd-chart-line": theme["--chart-line"],
    "--nutrition-macro-protein": theme["--nutrition-macro-protein"],
    "--nutrition-macro-carbs": theme["--nutrition-macro-carbs"],
    "--nutrition-macro-fat": theme["--nutrition-macro-fat"],
    "--cd-action-bg": actions.background,
    "--cd-action-hover": actions.hoverBackground,
    "--cd-action-text": actions.foreground,
    "--accent-action": actions.background,
    "--accent-action-hover": actions.hoverBackground,
    "--accent-action-text": actions.foreground,
  } as CSSProperties;
}
