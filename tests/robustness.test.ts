// File: tests/robustness.test.ts
// Prix, panier stocké, chargement des ressources tierces, point d'entrée

describe('parsePrice', () => {
  const { parsePrice } = require('../src/core/events');

  test('accepts a dot or a comma, rejects text and negative values', () => {
    expect(parsePrice('29.99')).toBe(29.99);
    expect(parsePrice(' 12,50 ')).toBe(12.5);
    expect(parsePrice('0')).toBe(0);
    expect(parsePrice('abc')).toBeNull();
    expect(parsePrice('')).toBeNull();
    expect(parsePrice('-3')).toBeNull();
  });
});

describe('Stored cart', () => {
  beforeEach(() => {
    jest.resetModules();
    localStorage.clear();
  });

  test('drops damaged entries and caps quantities', () => {
    localStorage.setItem('lecart-data', JSON.stringify({
      expiry: Date.now() + 60000,
      items: [
        { stripePriceId: 'price_a', name: 'A', price: 10, quantity: 2 },
        { stripePriceId: 'price_b', name: 'B', price: 'free', quantity: 1 },
        { stripePriceId: '', name: 'C', price: 5, quantity: 1 },
        { stripePriceId: 'price_d', name: 'D', price: 5, quantity: 5000 },
        null,
      ],
    }));
    const cart = require('../src/core/cart');
    cart.initCart();
    expect(cart.getItems()).toEqual([
      { stripePriceId: 'price_a', name: 'A', price: 10, quantity: 2 },
      { stripePriceId: 'price_d', name: 'D', price: 5, quantity: 100 },
    ]);
  });

  test('addItem ignores a zero quantity and caps the total', () => {
    const cart = require('../src/core/cart');
    cart.initCart();
    cart.addItem({ stripePriceId: 'price_a', name: 'A', price: 10 }, 0);
    expect(cart.getItems()).toHaveLength(0);
    cart.addItem({ stripePriceId: 'price_a', name: 'A', price: 10 }, 60);
    cart.addItem({ stripePriceId: 'price_a', name: 'A', price: 10 }, 60);
    expect(cart.getItems()[0].quantity).toBe(100);
  });
});

describe('Resource loader', () => {
  beforeEach(() => {
    jest.resetModules();
    document.head.innerHTML = '';
  });

  test('sets integrity and crossorigin when an SRI hash is given', () => {
    const { loadScript, loadStylesheet } = require('../src/utils/load-resource');
    loadScript('https://cdn.example.com/a.js', { integrity: 'sha384-abc' });
    const script = document.head.querySelector('script') as HTMLScriptElement;
    expect(script.integrity).toBe('sha384-abc');
    expect(script.crossOrigin).toBe('anonymous');

    loadStylesheet('https://cdn.example.com/a.css', { integrity: 'sha384-def' });
    const link = document.head.querySelector('link') as HTMLLinkElement;
    expect(link.integrity).toBe('sha384-def');
    expect(link.crossOrigin).toBe('anonymous');
  });

  test('a script that never answers is rejected after the timeout, then can be retried', async () => {
    jest.useFakeTimers();
    const { loadScript } = require('../src/utils/load-resource');
    const first = loadScript('https://cdn.example.com/slow.js', { timeoutMs: 1000 });
    jest.advanceTimersByTime(1000);
    await expect(first).rejects.toThrow('LeCart: timed out loading https://cdn.example.com/slow.js');
    expect(document.head.querySelector('script')).toBeNull();
    expect(loadScript('https://cdn.example.com/slow.js')).not.toBe(first);
    jest.useRealTimers();
  });

  test('a stylesheet URL with quotes is compared as text, not used in a selector', () => {
    const { loadStylesheet } = require('../src/utils/load-resource');
    const url = 'https://cdn.example.com/a.css?x="]';
    expect(() => loadStylesheet(url)).not.toThrow();
    loadStylesheet(url);
    expect(document.head.querySelectorAll('link')).toHaveLength(1);
  });
});

describe('safeImageUrl', () => {
  const { safeImageUrl } = require('../src/utils/dom');

  test('keeps http(s) and relative URLs only', () => {
    expect(safeImageUrl('https://cdn.example.com/a.jpg')).toBe('https://cdn.example.com/a.jpg');
    expect(safeImageUrl('/img/a.jpg')).toBe('http://localhost/img/a.jpg');
    expect(safeImageUrl('javascript:alert(1)')).toBeNull();
    expect(safeImageUrl('data:image/svg+xml,<svg/>')).toBeNull();
    expect(safeImageUrl(undefined)).toBeNull();
  });
});

describe('Entry point', () => {
  beforeEach(() => {
    jest.resetModules();
    localStorage.clear();
    document.body.innerHTML = '';
    delete (window as any).LeCart;
  });

  test('auto-initializes when loaded after DOMContentLoaded', () => {
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    document.body.innerHTML = `<div data-lecart-autoinit data-lecart-config='{"lecartApiKey":"k","checkoutEndpoint":"https://x","showCartBadge":false}'></div>`;
    const LeCart = require('../src/index').default;
    expect((window as any).LeCart).toBe(LeCart);
    expect(LeCart.getConfig().lecartApiKey).toBe('k');
    expect(document.querySelector('.lecart-container')).not.toBeNull();
    logSpy.mockRestore();
  });

  test('invalid JSON in data-lecart-config is reported, not thrown', () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    document.body.innerHTML = `<div data-lecart-autoinit data-lecart-config="{oops"></div>`;
    expect(() => require('../src/index')).not.toThrow();
    expect(errorSpy).toHaveBeenCalledWith('LeCart: data-lecart-config is not valid JSON', expect.any(Error));
    errorSpy.mockRestore();
  });

  test('clearCart refreshes the list and the badges', () => {
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    document.body.innerHTML = '<button data-lecart-open>Cart</button>';
    const LeCart = require('../src/index').default;
    LeCart.init({ lecartApiKey: 'k', checkoutEndpoint: 'https://x' });
    require('../src/core/cart').addItem({ stripePriceId: 'price_a', name: 'A', price: 10 });
    require('../src/ui/cart-ui').updateCartBadges();
    expect(document.querySelector('.lecart-badge')!.textContent).toBe('1');

    LeCart.clearCart();
    expect(document.querySelector('.lecart-badge')).toBeNull();
    expect(document.querySelector('.lecart-empty')).not.toBeNull();
    logSpy.mockRestore();
  });

  test('checkPaymentSuccess refreshes the badge and the list after a paid order', () => {
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    document.body.innerHTML = '<button data-lecart-open>Cart</button>';
    const LeCart = require('../src/index').default;
    LeCart.init({ lecartApiKey: 'k', checkoutEndpoint: 'https://x', showAddedFeedback: false });
    require('../src/core/cart').addItem({ stripePriceId: 'price_a', name: 'A', price: 10 });
    require('../src/ui/cart-ui').updateCartBadges();
    expect(document.querySelector('.lecart-badge')!.textContent).toBe('1');

    localStorage.setItem('lecart-checkout', JSON.stringify({ cartId: 'cart_paid', expiry: Date.now() + 60000 }));
    window.history.replaceState({}, '', '/shop?payment_success=true&cart_id=cart_paid');
    LeCart.checkPaymentSuccess();

    expect(document.querySelector('.lecart-badge')).toBeNull();
    expect(document.querySelector('.lecart-empty')).not.toBeNull();
    expect(document.querySelector('.lecart-notification-success')).not.toBeNull();
    window.history.replaceState({}, '', '/');
    logSpy.mockRestore();
  });

  test('setLanguage redraws the cart texts', () => {
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    const LeCart = require('../src/index').default;
    LeCart.init({ lecartApiKey: 'k', checkoutEndpoint: 'https://x', language: 'en', detectBrowserLanguage: false, showCartBadge: false });
    expect(document.querySelector('#lecart-title')!.textContent).toBe('Your Cart');
    LeCart.setLanguage('fr');
    expect(LeCart.getLanguage()).toBe('fr');
    expect(document.querySelector('#lecart-title')!.textContent).toBe('Votre Panier');
    expect(document.querySelector('.lecart-checkout-btn')!.textContent).toBe('Passer à la caisse');
    expect(typeof LeCart.version).toBe('string');
    logSpy.mockRestore();
  });
});
