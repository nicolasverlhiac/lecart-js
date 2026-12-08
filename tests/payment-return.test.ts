// File: tests/payment-return.test.ts
// Création de la session (erreurs, URL de redirection, double envoi) et retour de Stripe

jest.mock('../src/i18n', () => ({
  t: jest.fn((key: string) => key),
  initTranslations: jest.fn(),
  getCurrentLanguage: jest.fn(() => 'en'),
}));

jest.mock('../src/ui/cart-ui', () => ({
  initUI: jest.fn(),
  openCart: jest.fn(),
  updateCartBadges: jest.fn(),
}));

// Même origine que jsdom (http://localhost), seul le chemin change
const PAGE = '/boutique';
let assigned: string | null;

function setup() {
  jest.resetModules();
  document.body.innerHTML = '';
  localStorage.clear();
  window.history.replaceState({}, '', PAGE);
  const { init } = require('../src/core');
  const stripe = require('../src/api/stripe');
  const cart = require('../src/core/cart');
  const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
  init({ lecartApiKey: 'key', checkoutEndpoint: 'https://api.example.com/checkout' });
  logSpy.mockRestore();
  watchRedirect(stripe);
  return { stripe, cart };
}

const items = { items: [{ stripePriceId: 'price_a', quantity: 1 }] };

beforeEach(() => {
  assigned = null;
  (global as any).fetch = jest.fn();
});

// jsdom ne navigue pas : la redirection est observée sur l'objet navigation
function watchRedirect(stripe: any) {
  jest.spyOn(stripe.navigation, 'go').mockImplementation((...args: unknown[]) => { assigned = args[0] as string; });
}

describe('createCheckoutSession', () => {
  test('stores the cart id, sends it to the API and redirects to the session URL', async () => {
    const { stripe } = setup();
    (global.fetch as jest.Mock).mockResolvedValue({ ok: true, json: async () => ({ url: 'https://checkout.stripe.com/c/abc' }) });

    await stripe.createCheckoutSession(items);

    const body = JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body);
    const pending = JSON.parse(localStorage.getItem('lecart-checkout')!);
    expect(body.metadata.cart_id).toBe(pending.cartId);
    expect(pending.cartId).toMatch(/^cart_[0-9a-f]{32}$/);
    expect(new URL(body.success_url).searchParams.get('cart_id')).toBe(pending.cartId);
    expect(assigned).toBe('https://checkout.stripe.com/c/abc');
  });

  test('refuses a session URL that is not http(s)', async () => {
    const { stripe } = setup();
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    (global.fetch as jest.Mock).mockResolvedValue({ ok: true, json: async () => ({ url: 'javascript:alert(1)' }) });

    await stripe.createCheckoutSession(items);

    expect(assigned).toBeNull();
    expect(document.querySelector('.lecart-loading-overlay')).toBeNull();
    expect(document.querySelector('.lecart-notification-error')!.getAttribute('role')).toBe('alert');
    errorSpy.mockRestore();
  });

  test('logs the error message returned by the API', async () => {
    const { stripe } = setup();
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    (global.fetch as jest.Mock).mockResolvedValue({ ok: false, status: 429, json: async () => ({ error: 'Too many requests' }) });

    await stripe.createCheckoutSession(items);

    expect(errorSpy.mock.calls[0][1].message).toBe('Error: 429 (Too many requests)');
    expect(document.querySelector('.lecart-notification-message')!.textContent).toBe('checkout.error');
    expect(document.querySelector('.lecart-notification-close')!.getAttribute('aria-label')).toBe('notifications.close');
    errorSpy.mockRestore();
  });

  test('ignores a second click while a session is being created', async () => {
    const { stripe } = setup();
    let resolveFetch: (value: unknown) => void = () => {};
    (global.fetch as jest.Mock).mockReturnValue(new Promise(resolve => { resolveFetch = resolve; }));

    const first = stripe.createCheckoutSession(items);
    await stripe.createCheckoutSession(items);
    expect(global.fetch).toHaveBeenCalledTimes(1);

    resolveFetch({ ok: true, json: async () => ({ url: 'https://checkout.stripe.com/c/abc' }) });
    await first;
    expect(assigned).toBe('https://checkout.stripe.com/c/abc');
  });

  test('resetAfterPageRestore removes a stuck overlay', async () => {
    const { stripe } = setup();
    (global.fetch as jest.Mock).mockReturnValue(new Promise(() => {}));
    stripe.createCheckoutSession(items);
    expect(document.querySelector('.lecart-loading-overlay')).not.toBeNull();
    stripe.resetAfterPageRestore();
    expect(document.querySelector('.lecart-loading-overlay')).toBeNull();
  });
});

describe('checkPaymentSuccess', () => {
  test('a shared link with payment_success=true does not clear the cart', () => {
    const { stripe, cart } = setup();
    cart.addItem({ stripePriceId: 'price_a', name: 'A', price: 10 });
    const pending = JSON.stringify({ cartId: 'cart_real', expiry: Date.now() + 60000 });
    localStorage.setItem('lecart-checkout', pending);
    window.history.replaceState({}, '', `${PAGE}?payment_success=true&cart_id=cart_forged&utm=x`);

    stripe.checkPaymentSuccess();

    // Le paiement en cours reste reconnu au vrai retour de Stripe
    expect(localStorage.getItem('lecart-checkout')).toBe(pending);

    expect(cart.getItems()).toHaveLength(1);
    expect(document.querySelector('.lecart-notification-success')).toBeNull();
    // L'URL est nettoyée, les autres paramètres sont gardés
    expect(window.location.search).toBe('?utm=x');
  });

  test('clears the cart when the cart id matches', async () => {
    const { stripe, cart } = setup();
    cart.addItem({ stripePriceId: 'price_a', name: 'A', price: 10 });
    (global.fetch as jest.Mock).mockResolvedValue({ ok: true, json: async () => ({ url: 'https://checkout.stripe.com/c/abc' }) });
    await stripe.createCheckoutSession(items);
    const successUrl = JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body).success_url;

    window.history.replaceState({}, '', successUrl);
    stripe.checkPaymentSuccess();

    expect(cart.getItems()).toHaveLength(0);
    expect(localStorage.getItem('lecart-checkout')).toBeNull();
    expect(document.querySelector('.lecart-notification-success')!.getAttribute('role')).toBe('status');
    expect(window.location.search).toBe('');
  });

  test('an expired pending checkout is ignored', () => {
    const { stripe, cart } = setup();
    cart.addItem({ stripePriceId: 'price_a', name: 'A', price: 10 });
    localStorage.setItem('lecart-checkout', JSON.stringify({ cartId: 'cart_old', expiry: Date.now() - 1000 }));
    window.history.replaceState({}, '', `${PAGE}?payment_success=true&cart_id=cart_old`);

    stripe.checkPaymentSuccess();

    expect(cart.getItems()).toHaveLength(1);
  });
});
