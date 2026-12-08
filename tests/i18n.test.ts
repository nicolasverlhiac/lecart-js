// File: tests/i18n.test.ts
// Choix de la langue, traductions personnalisées et repli

function load(language: string | undefined, browser: string, extra: Record<string, unknown> = {}) {
  jest.resetModules();
  Object.defineProperty(window.navigator, 'language', { value: browser, configurable: true });
  const i18n = require('../src/i18n');
  i18n.initTranslations({
    lecartApiKey: 'k',
    checkoutEndpoint: 'https://x',
    detectBrowserLanguage: true,
    fallbackLanguage: 'en',
    ...(language ? { language } : {}),
    ...extra,
  });
  return i18n;
}

describe('i18n', () => {
  test('a browser language that LeCart does not have falls back to the `language` option', () => {
    expect(load('fr', 'de-DE').t('cart.title')).toBe('Votre Panier');
    expect(load('fr', 'es').getCurrentLanguage()).toBe('fr');
  });

  test('an available browser language wins when detection is on', () => {
    expect(load('fr', 'en-US').getCurrentLanguage()).toBe('en');
    expect(load('en', 'fr-FR').getCurrentLanguage()).toBe('fr');
  });

  test('detectBrowserLanguage: false keeps the `language` option', () => {
    expect(load('fr', 'en-US', { detectBrowserLanguage: false }).getCurrentLanguage()).toBe('fr');
  });

  test('an unknown `language` uses fallbackLanguage', () => {
    const i18n = load('xx', 'de-DE', { fallbackLanguage: 'fr' });
    expect(i18n.getCurrentLanguage()).toBe('fr');
  });

  test('custom translations are merged key by key and missing keys fall back to English', () => {
    const i18n = load('fr', 'fr-FR', {
      translations: {
        fr: { cart: { title: 'Mon panier' } },
        es: { cart: { title: 'Mi carrito' } },
      },
    });
    expect(i18n.t('cart.title')).toBe('Mon panier');
    expect(i18n.t('cart.checkout')).toBe('Passer à la caisse');

    // Une langue fournie seulement par le site : les clés absentes viennent de l'anglais
    i18n.setLanguage('es');
    expect(i18n.t('cart.title')).toBe('Mi carrito');
    expect(i18n.t('cart.checkout')).toBe('Checkout');
  });

  test('setLanguage with an unknown language uses the fallback, and params are replaced', () => {
    const i18n = load('fr', 'fr-FR');
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    i18n.setLanguage('it');
    expect(i18n.getCurrentLanguage()).toBe('en');
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
    expect(i18n.t('cart.remove', { name: 'A $& B' })).toBe('Remove A $& B');
    const missing = jest.spyOn(console, 'warn').mockImplementation(() => {});
    expect(i18n.t('does.not.exist')).toBe('does.not.exist');
    missing.mockRestore();
  });
});
