import enTranslations from './en';
import frTranslations from './fr';
import type { LeCartConfig } from '../core/config';

type TranslationPath = string;
type TranslationParams = Record<string, any>;

// Traductions par défaut
const defaultTranslations: Record<string, any> = {
  en: enTranslations,
  fr: frTranslations,
};

let currentLanguage = 'en';
let fallbackLanguage = 'en';
let translations: any = { ...defaultTranslations.en };
let customTranslations: Record<string, any> = {};

function isObject(value: unknown): value is Record<string, any> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

// Fusion récursive : une traduction personnalisée de `cart.title` garde les autres clés de `cart`
function deepMerge(base: Record<string, any>, override: Record<string, any>): Record<string, any> {
  const result: Record<string, any> = { ...base };
  Object.keys(override).forEach(key => {
    result[key] = isObject(base[key]) && isObject(override[key])
      ? deepMerge(base[key], override[key])
      : override[key];
  });
  return result;
}

// Initialisation des traductions.
// Ordre : langue du navigateur (si detectBrowserLanguage et si elle est disponible),
// sinon `language`, sinon `fallbackLanguage`, sinon l'anglais.
export function initTranslations(config: LeCartConfig): void {
  customTranslations = config.translations || {};
  fallbackLanguage = config.fallbackLanguage && hasLanguage(config.fallbackLanguage) ? config.fallbackLanguage : 'en';

  let initialLanguage = config.language && hasLanguage(config.language) ? config.language : fallbackLanguage;

  if (config.detectBrowserLanguage && typeof navigator !== 'undefined' && navigator.language) {
    const browserLang = navigator.language.split('-')[0].toLowerCase();
    if (hasLanguage(browserLang)) {
      initialLanguage = browserLang;
    }
  }

  setLanguage(initialLanguage);
}

// Vérification de la disponibilité d'une langue
function hasLanguage(lang: string): boolean {
  return lang in defaultTranslations || lang in customTranslations;
}

// Changement de langue (l'interface est redessinée par LeCart.setLanguage)
export function setLanguage(lang: string): void {
  if (!hasLanguage(lang)) {
    console.warn(`LeCart: Language "${lang}" not available, falling back to "${fallbackLanguage}"`);
    lang = fallbackLanguage;
  }

  currentLanguage = lang;
  translations = deepMerge(defaultTranslations[lang] || {}, customTranslations[lang] || {});
}

export function getCurrentLanguage(): string {
  return currentLanguage;
}

function lookup(source: any, path: TranslationPath): string | undefined {
  let value: any = source;
  for (const key of path.split('.')) {
    if (value === undefined || value === null) break;
    value = value[key];
  }
  return typeof value === 'string' ? value : undefined;
}

// Obtention d'une traduction : langue courante, puis anglais
export function t(path: TranslationPath, params?: TranslationParams): string {
  let value = lookup(translations, path);
  if (value === undefined && currentLanguage !== 'en') {
    value = lookup(defaultTranslations.en, path);
  }

  if (value === undefined) {
    console.warn(`LeCart: Missing translation for "${path}"`);
    return path;
  }

  // Remplacement des paramètres
  if (params) {
    return Object.entries(params).reduce((str, [key, val]) => {
      return str.split(`{{${key}}}`).join(String(val));
    }, value);
  }

  return value;
}
