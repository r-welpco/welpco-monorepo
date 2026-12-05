/**
 * Strings that exist only in the redesigned dashboard, one file pair per
 * screen. They are merged under the `next` namespace by `loadNextMessages`.
 */
import shellEn from "./shell.en.json";
import shellFr from "./shell.fr.json";

export const nextMessages = {
  en: { shell: shellEn },
  fr: { shell: shellFr },
} as const;
