// File: tests/delivery-ui.test.ts

import { DeliveryMethod, PickupPoint, PickupPointProviderContext } from '../src/delivery/types';

jest.mock('../src/storage/local-storage', () => ({
  saveCart: jest.fn(),
  loadCart: jest.fn(() => [
    { stripePriceId: 'price_a', name: 'Illustration', price: 25, quantity: 1 },
  ]),
  initStorage: jest.fn(),
}));

jest.mock('../src/i18n', () => ({
  t: jest.fn((key: string) => key),
  initTranslations: jest.fn(),
}));

jest.mock('../src/api/stripe', () => ({
  createCheckoutSession: jest.fn(),
  checkPaymentSuccess: jest.fn(),
}));

const point: PickupPoint = {
  id: '031814',
  name: 'locker popin bordeaux',
  address1: '9 RUE HUGUERIE',
  postalCode: '33000',
  city: 'BORDEAUX',
  country: 'FR',
  carrier: 'Test',
};

let mountContext: PickupPointProviderContext | null;
let mountImpl: (container: HTMLElement, ctx: PickupPointProviderContext) => void | Promise<void>;
const provider = {
  carrier: 'Test',
  mount: jest.fn((container: HTMLElement, ctx: PickupPointProviderContext) => mountImpl(container, ctx)),
  onVisible: jest.fn(),
};

const relay: DeliveryMethod = {
  id: 'relay',
  label: 'Point relais',
  description: '3 à 5 jours',
  price: 4.9,
  shippingRate: 'shr_relay',
  pickupPoint: { provider, countries: ['FR'] },
};

const home: DeliveryMethod = {
  id: 'home',
  label: 'Domicile',
  price: 0,
  shippingRate: 'shr_home',
};

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

function setup(deliveryMethods?: DeliveryMethod[], extra: Record<string, unknown> = {}) {
  jest.resetModules();
  document.body.innerHTML = '';
  const { init } = require('../src/core');
  const ui = require('../src/ui/cart-ui');
  const stripe = require('../src/api/stripe');
  const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
  init({
    lecartApiKey: 'key',
    checkoutEndpoint: 'https://api.example.com/checkout',
    showCartBadge: false,
    ...(deliveryMethods ? { deliveryMethods } : {}),
    ...extra,
  });
  logSpy.mockRestore();
  ui.openCart();
  return { ui, createCheckoutSession: stripe.createCheckoutSession as jest.Mock };
}

const $ = (selector: string) => document.querySelector(selector) as HTMLElement | null;

describe('Delivery UI', () => {
  beforeEach(() => {
    localStorage.clear();
    mountContext = null;
    mountImpl = (_container, ctx) => { mountContext = ctx; };
    provider.mount.mockClear();
    provider.onVisible.mockClear();
  });

  test('renders nothing new without deliveryMethods', () => {
    const { createCheckoutSession } = setup();
    expect($('.lecart-delivery')).toBeNull();
    expect($('.lecart-checkout-btn')!.getAttribute('aria-disabled')).toBeNull();

    $('.lecart-checkout-btn')!.click();
    expect(createCheckoutSession).toHaveBeenCalledTimes(1);
    expect($('.lecart-pickup-layer')).toBeNull();
  });

  test('single method: no radio, pickup required before checkout', async () => {
    const { createCheckoutSession } = setup([relay]);

    expect($('.lecart-delivery-method-single')!.textContent).toContain('Point relais');
    expect($('.lecart-delivery-method-description')!.textContent).toBe('3 à 5 jours');
    expect(document.querySelectorAll('input[name="lecart-delivery-method"]')).toHaveLength(0);
    expect($('.lecart-pickup-choose')).not.toBeNull();
    expect($('.lecart-checkout-btn')!.getAttribute('aria-disabled')).toBe('true');

    // Paiement demandé sans point relais : message et ouverture du sélecteur
    $('.lecart-checkout-btn')!.click();
    expect(createCheckoutSession).not.toHaveBeenCalled();
    expect($('.lecart-delivery-error')!.textContent).toBe('delivery.pickupPointRequired');
    expect($('.lecart-pickup-layer')!.hidden).toBe(false);
    await flush();
    expect(provider.mount).toHaveBeenCalledTimes(1);
    expect(mountContext).toMatchObject({ countries: ['FR'], country: 'FR', postalCode: undefined });
    expect(provider.onVisible).toHaveBeenCalled();

    // Rien de sélectionné : le bouton de validation est inactif
    const confirm = $('.lecart-pickup-confirm') as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    confirm.click();

    mountContext!.onSelect(point);
    expect(confirm.disabled).toBe(false);
    expect($('.lecart-pickup-selection')!.textContent).toContain('locker popin bordeaux');
    confirm.click();

    expect($('.lecart-pickup-layer')!.hidden).toBe(true);
    expect($('.lecart-delivery-error')).toBeNull();
    expect($('.lecart-delivery .lecart-pickup-point-name')!.textContent).toBe('locker popin bordeaux');
    expect($('.lecart-delivery .lecart-pickup-point-address')!.textContent).toBe('9 RUE HUGUERIE, 33000 BORDEAUX, FR');
    expect($('.lecart-checkout-btn')!.getAttribute('aria-disabled')).toBeNull();

    $('.lecart-checkout-btn')!.click();
    expect(createCheckoutSession).toHaveBeenCalledTimes(1);
  });

  test('reopening keeps the mounted selector and prefills from the chosen point', async () => {
    localStorage.setItem('lecart-delivery', JSON.stringify({
      methodId: 'relay', pickupPoints: { relay: point }, expiry: Date.now() + 60000,
    }));
    setup([relay]);

    $('.lecart-pickup-change')!.click();
    await flush();
    expect(mountContext).toMatchObject({ postalCode: '33000', country: 'FR' });
    expect(($('.lecart-pickup-confirm') as HTMLButtonElement).disabled).toBe(false);

    // Fermeture par Échap sans valider, puis réouverture : pas de second montage
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect($('.lecart-pickup-layer')!.hidden).toBe(true);
    $('.lecart-pickup-change')!.click();
    expect(provider.mount).toHaveBeenCalledTimes(1);
    expect(provider.onVisible).toHaveBeenCalledTimes(2);

    // Désélection dans le widget
    mountContext!.onSelect(null);
    expect(($('.lecart-pickup-confirm') as HTMLButtonElement).disabled).toBe(true);
    expect($('.lecart-pickup-hint')!.textContent).toBe('delivery.noPickupPointSelected');

    ($('.lecart-pickup-backdrop') as HTMLElement).click();
    expect($('.lecart-pickup-layer')!.hidden).toBe(true);
    // Le point validé auparavant est conservé
    expect($('.lecart-delivery .lecart-pickup-point-name')!.textContent).toBe('locker popin bordeaux');
  });

  test('two methods: radios, prices and switching to home delivery', () => {
    const { createCheckoutSession } = setup([relay, home], { currency: 'EUR' });

    const radios = document.querySelectorAll('input[name="lecart-delivery-method"]');
    expect(radios).toHaveLength(2);
    expect((radios[0] as HTMLInputElement).checked).toBe(true);
    expect(document.querySelectorAll('.lecart-delivery-method-price')[1].textContent).toBe('delivery.free');
    expect($('.lecart-pickup-summary')).not.toBeNull();

    (radios[1] as HTMLInputElement).click();
    expect($('.lecart-pickup-summary')).toBeNull();
    expect($('.lecart-delivery-method-selected input')!.getAttribute('value')).toBe('home');
    expect($('.lecart-checkout-btn')!.getAttribute('aria-disabled')).toBeNull();

    $('.lecart-checkout-btn')!.click();
    expect(createCheckoutSession).toHaveBeenCalledTimes(1);
  });

  test('renders third-party pickup data as text', async () => {
    setup([relay]);
    $('.lecart-pickup-choose')!.click();
    await flush();
    mountContext!.onSelect({ ...point, name: '<img src=x onerror="window.__xss=1">' });
    ($('.lecart-pickup-confirm') as HTMLButtonElement).click();

    expect($('.lecart-delivery img')).toBeNull();
    expect($('.lecart-delivery .lecart-pickup-point-name')!.textContent).toBe('<img src=x onerror="window.__xss=1">');
  });

  test('shows an error when the selector fails to load, and retries', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    mountImpl = () => Promise.reject(new Error('network'));
    const { ui } = setup([relay]);

    $('.lecart-pickup-choose')!.click();
    expect($('.lecart-pickup-status')!.textContent).toBe('delivery.loading');
    await flush();
    expect($('.lecart-pickup-status')!.textContent).toBe('delivery.loadError');
    expect($('.lecart-pickup-status')!.className).toContain('lecart-pickup-status-error');

    // Fermer le panier ferme aussi le sélecteur
    ui.closeCart();
    expect($('.lecart-pickup-layer')!.hidden).toBe(true);

    mountImpl = (_container, ctx) => { mountContext = ctx; };
    ui.openCart();
    $('.lecart-pickup-choose')!.click();
    await flush();
    expect(provider.mount).toHaveBeenCalledTimes(2);
    expect($('.lecart-pickup-status')!.hidden).toBe(true);
    errorSpy.mockRestore();
  });

  test('reopening while the selector is still loading keeps the loading message', async () => {
    let resolveMount: () => void = () => {};
    mountImpl = () => new Promise<void>(resolve => { resolveMount = resolve; });
    setup([relay]);

    $('.lecart-pickup-choose')!.click();
    ($('.lecart-pickup-close') as HTMLElement).click();
    $('.lecart-pickup-choose')!.click();
    expect($('.lecart-pickup-status')!.textContent).toBe('delivery.loading');
    await flush();
    resolveMount();
    await flush();
    expect($('.lecart-pickup-status')!.hidden).toBe(true);
    expect(provider.mount).toHaveBeenCalledTimes(1);
  });

  test('warns when shippingOptions is also set', () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    setup([home], { shippingOptions: ['shr_old'] });
    expect(warnSpy).toHaveBeenCalledWith('LeCart: deliveryMethods is set, shippingOptions will be ignored');
    warnSpy.mockRestore();
  });
});
