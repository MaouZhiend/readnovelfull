export type TranslateTargetCode =
  | 'id'
  | 'en'
  | 'ja'
  | 'ko'
  | 'zh'
  | 'ms'
  | 'es'
  | 'fr'
  | 'ar';

export type TranslatePreferenceCode = 'site' | TranslateTargetCode;

export interface TranslateLanguageOption {
  code: TranslateTargetCode;
  labelEn: string;
  labelId: string;
  promptName: string;
}

export const TRANSLATE_LANGUAGES: TranslateLanguageOption[] = [
  { code: 'id', labelEn: 'Indonesian (ID)', labelId: 'Bahasa Indonesia (ID)', promptName: 'Indonesian' },
  { code: 'en', labelEn: 'English (EN)', labelId: 'Bahasa Inggris (EN)', promptName: 'English' },
  { code: 'ja', labelEn: 'Japanese (JA)', labelId: 'Bahasa Jepang (JA)', promptName: 'Japanese' },
  { code: 'ko', labelEn: 'Korean (KO)', labelId: 'Bahasa Korea (KO)', promptName: 'Korean' },
  { code: 'zh', labelEn: 'Chinese (ZH)', labelId: 'Bahasa Mandarin (ZH)', promptName: 'Simplified Chinese' },
  { code: 'ms', labelEn: 'Malay (MS)', labelId: 'Bahasa Melayu (MS)', promptName: 'Malay' },
  { code: 'es', labelEn: 'Spanish (ES)', labelId: 'Bahasa Spanyol (ES)', promptName: 'Spanish' },
  { code: 'fr', labelEn: 'French (FR)', labelId: 'Bahasa Prancis (FR)', promptName: 'French' },
  { code: 'ar', labelEn: 'Arabic (AR)', labelId: 'Bahasa Arab (AR)', promptName: 'Arabic' },
];

export const ALLOWED_TRANSLATE_TARGET_CODES = new Set<string>(
  TRANSLATE_LANGUAGES.map((item) => item.code)
);

export const ALLOWED_TRANSLATE_PREFERENCE_CODES = new Set<string>([
  'site',
  ...TRANSLATE_LANGUAGES.map((item) => item.code),
]);

export function resolveChapterTranslateLanguage(
  preferred: string | undefined,
  siteLanguage: 'en' | 'id'
): TranslateTargetCode {
  if (preferred && preferred !== 'site' && ALLOWED_TRANSLATE_TARGET_CODES.has(preferred)) {
    return preferred as TranslateTargetCode;
  }
  return siteLanguage === 'id' ? 'id' : 'en';
}
