// File: tests/cart-ui.test.ts
// Rendu du panier : données affichées comme du texte, gestionnaires de quantité, accessibilité

jest.mock('../src/i18n', () => ({
  t: jest.fn((key: string, params?: Record<string, string>) => (params && params.name ? `${key}:${params.name}` : key)),
  initTranslations: jest.fn(),
  getCurrentLanguage: jest.fn(() => 'en'),
}));

jest.mock('../src/api/stripe', () => ({
  createCheckoutSession: jest.fn(),
  checkPaymentSuccess: jest.fn(),
  resetAfterPageRestore: jest.fn(),
}));

const $ = (selector: string) => document.querySelector(selector) as HTMLElement | null;

function setup(extra: Record<string, unknown> = {}) {
  jest.resetModules();
  document.body.innerHTML = '';
  document.head.innerHTML = '';
  localStorage.clear();
  const { init } = require('../src/core');
  const ui = require('../src/ui/cart-ui');
  const cart = require('../src/core/cart');
  const stripe = require('../src/api/stripe');
  const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
  init({ lecartApiKey: 'key', checkoutEndpoint: 'https://api.example.com/checkout', ...extra });
  logSpy.mockRestore();
  return { ui, cart, stripe };
}

describe('Cart UI', () => {
  test('renders product data as text, never as HTML', () => {
    const { ui, cart } = setup();
    (window as any).__xss = 0;
    cart.addItem({
      stripePriceId: 'price_x',
      name: '<img src=x onerror="window.__xss=1">',
      variant: '<b>bold</b>',
      price: 10,
      image: 'javascript:alert(1)',
    });
    ui.openCart();

    expect($('.lecart-items img')).toBeNull();
    expect($('.lecart-items b')).toBeNull();
    expect($('.lecart-item-name')!.textContent).toBe('<img src=x onerror="window.__xss=1">');
    expect($('.lecart-item-variant')!.textContent).toBe('<b>bold</b>');
    expect((window as any).__xss).toBe(0);
  });

  test('keeps http(s) images, with an empty alt', () => {
    const { ui, cart } = setup();
    cart.addItem({ stripePriceId: 'price_a', name: 'A', price: 10, image: 'https://cdn.example.com/a.jpg' });
    ui.openCart();
    const img = $('.lecart-item-image img') as HTMLImageElement;
    expect(img.src).toBe('https://cdn.example.com/a.jpg');
    expect(img.alt).toBe('');
  });

  test('quantity buttons, input and remove update the cart and keep the focus', () => {
    const { ui, cart } = setup();
    cart.addItem({ stripePriceId: 'price_a', name: 'A', price: 10 }, 2);
    cart.addItem({ stripePriceId: 'price_b', name: 'B', price: 5 });
    ui.openCart();

    const firstItem = () => document.querySelectorAll('.lecart-item')[0] as HTMLElement;
    const inc = firstItem().querySelector('[data-action="inc"]') as HTMLButtonElement;
    expect(inc.getAttribute('aria-label')).toBe('cart.increase:A');
    inc.focus();
    inc.click();
    expect(cart.getItems()[0].quantity).toBe(3);
    // La liste est redessinée mais le focus reste sur le « + » du même article
    expect(document.activeElement).toBe(firstItem().querySelector('[data-action="inc"]'));

    (firstItem().querySelector('[data-action="dec"]') as HTMLButtonElement).click();
    expect(cart.getItems()[0].quantity).toBe(2);

    const input = firstItem().querySelector('[data-action="quantity"]') as HTMLInputElement;
    expect(input.getAttribute('aria-label')).toBe('cart.quantity:A');
    input.value = '500';
    input.dispatchEvent(new Event('change'));
    expect(cart.getItems()[0].quantity).toBe(100);

    input.value = 'abc';
    firstItem().querySelector<HTMLInputElement>('[data-action="quantity"]')!.value = 'abc';
    firstItem().querySelector('[data-action="quantity"]')!.dispatchEvent(new Event('change'));
    expect(cart.getItems()[0].quantity).toBe(1);

    // « - » à 1 ne descend pas à zéro
    (firstItem().querySelector('[data-action="dec"]') as HTMLButtonElement).click();
    expect(cart.getItems()[0].quantity).toBe(1);

    const remove = firstItem().querySelector('[data-action="remove"]') as HTMLButtonElement;
    expect(remove.getAttribute('aria-label')).toBe('cart.remove:A');
    remove.focus();
    remove.click();
    expect(cart.getItems().map((i: any) => i.stripePriceId)).toEqual(['price_b']);
    // L'article a disparu : le focus passe au bouton de suppression de l'article restant
    expect(document.activeElement).toBe(firstItem().querySelector('[data-action="remove"]'));
  });

  test('is an accessible dialog: focus on open, Escape, Tab trap, focus back on close', () => {
    const { ui, cart } = setup();
    cart.addItem({ stripePriceId: 'price_a', name: 'A', price: 10 });
    const opener = document.createElement('button');
    document.body.appendChild(opener);
    opener.focus();

    ui.openCart();
    const panel = $('.lecart-panel')!;
    expect(panel.getAttribute('role')).toBe('dialog');
    expect(panel.getAttribute('aria-modal')).toBe('true');
    expect($('#lecart-title')!.textContent).toBe('cart.title');
    expect($('.lecart-close')!.getAttribute('aria-label')).toBe('cart.close');
    expect(document.activeElement).toBe($('.lecart-close'));

    // Tab depuis le dernier contrôle revient au premier, Maj+Tab depuis le premier va au dernier
    $('.lecart-checkout-btn')!.focus();
    const tab = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true });
    document.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe($('.lecart-close'));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, cancelable: true }));
    expect(document.activeElement).toBe($('.lecart-checkout-btn'));

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect($('.lecart-open')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  test('with an empty cart, Tab stays on the controls that are shown', () => {
    const { ui } = setup();
    ui.openCart();
    expect(($('.lecart-footer') as HTMLElement).hidden).toBe(true);
    expect(document.activeElement).toBe($('.lecart-close'));
    const tab = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true });
    document.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe($('.lecart-close'));
  });

  test('a page restored from the back-forward cache removes the loading overlay', () => {
    const { stripe } = setup();
    const event = new Event('pageshow') as any;
    event.persisted = true;
    window.dispatchEvent(event);
    expect(stripe.resetAfterPageRestore).toHaveBeenCalled();
  });

  test('refreshUI updates the texts already displayed', () => {
    const { ui } = setup();
    const i18n = require('../src/i18n');
    (i18n.t as jest.Mock).mockImplementation((key: string) => `fr:${key}`);
    ui.refreshUI();
    expect($('#lecart-title')!.textContent).toBe('fr:cart.title');
    expect($('.lecart-checkout-btn')!.textContent).toBe('fr:cart.checkout');
    expect($('.lecart-subtotal-label')!.textContent).toBe('fr:cart.subtotal');
    expect($('.lecart-close')!.getAttribute('aria-label')).toBe('fr:cart.close');
  });

  test('loads the stylesheet of the running version unless the page already has one', () => {
    setup();
    const link = document.getElementById('lecart-stylesheet') as HTMLLinkElement;
    // Hors build la version est un marqueur : l'URL reste celle de unpkg, sans version
    expect(link.href).toBe('https://unpkg.com/lecart/dist/lecart.css');

    setup({ cssPath: '/assets/lecart.css' });
    expect((document.getElementById('lecart-stylesheet') as HTMLLinkElement).getAttribute('href')).toBe('/assets/lecart.css');
  });
});
