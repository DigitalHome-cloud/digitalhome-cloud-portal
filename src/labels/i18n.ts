import { useTranslation } from "gatsby-plugin-react-i18next";

/** Maker-5's useT() over the Portal's i18next: t(key, vars) and the page's language. */
export type Lang = "en" | "de" | "fr";
export function useT(): { t: (key: string, vars?: Record<string, unknown>) => string; lang: Lang } {
  const { t, i18n } = useTranslation();
  const l = (i18n.language || "en").slice(0, 2);
  return { t: (key, vars) => t(key, vars ?? {}) as string, lang: (["en", "de", "fr"].includes(l) ? l : "en") as Lang };
}
