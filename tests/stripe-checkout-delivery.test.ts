// File: tests/stripe-checkout-delivery.test.ts

import { DeliveryMethod, PickupPoint } from '../src/delivery/types';

global.fetch = jest.fn();

jest.mock('../src/i18n', () => ({
  initTranslations: jest.fn(),
  t: jest.fn((key: string) => key),
}));

jest.mock('../src/storage/local-storage', () => ({
  initStorage: jest.fn(),
  saveCart: jest.fn(),
  loadCart: jest.fn(() => []),
}));

jest.mock('../src/ui/cart-ui', () => ({
  initUI: jest.fn(),
}));

jest.mock('../src/core/events', () => ({
  setupEventListeners: jest.fn(),
}));

const items = [{ stripePriceId: 'price_123', quantity: 2 }];

// Réglages actuels de marionlegallen.com (LeCart 1.5.0)
const marionConfig = {
  lecartApiKey: 'lecart_test',
  checkoutEndpoint: 'https://api.example.com/create-checkout',
  collectShippingAddress: true,
  shippingCountries: ['FR', 'MC', 'AD'],
  collectPhoneNumber: true,
  shippingOptions: ['shr_1Uk9G8K4x9OfvpjaYvYbydhu'],
};

const relay: DeliveryMethod = {
  id: 'mondial-relay',
  label: 'Point relais Mondial Relay',
  shippingRate: 'shr_relay',
  pickupPoint: { provider: 'mondial-relay', brand: 'BDTEST', countries: ['FR', 'MC', 'AD'] },
};

const point: PickupPoint = {
  id: '066974',
  name: 'AGENCE MONDIAL RELAY',
  address1: '9 AVENUE ANTOINE PINAY',
  postalCode: '59510',
  city: 'HEM',
  country: 'FR',
  carrier: 'Mondial Relay',
};

function setup(config: Record<string, unknown>) {
  jest.resetModules();
  const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
  require('../src/core').init(config);
  logSpy.mockRestore();
  return {
    createCheckoutSession: require('../src/api/stripe').createCheckoutSession,
    delivery: require('../src/delivery') as typeof import('../src/delivery'),
  };
}

function lastRequestBody() {
  const calls = (global.fetch as jest.Mock).mock.calls;
  return JSON.parse(calls[calls.length - 1][1].body);
}

describe('Checkout request with delivery methods', () => {
  beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = '';
    (global.fetch as jest.Mock).mockReset();
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: async () => ({ url: 'https://checkout.stripe.com/session_123' }),
    });
  });

  test('without deliveryMethods the request is unchanged', async () => {
    const { createCheckoutSession } = setup(marionConfig);
    await createCheckoutSession({ items });

    const body = lastRequestBody();
    expect(Object.keys(body)).toEqual([
      'items',
      'success_url',
      'cancel_url',
      'metadata',
      'shipping_address_collection',
      'phone_number_collection',
      'shipping_options',
    ]);
    expect(body).toEqual({
      items,
      success_url: expect.stringContaining('payment_success=true'),
      cancel_url: window.location.href,
      metadata: { cart_id: expect.stringMatching(/^cart_/) },
      shipping_address_collection: { allowed_countries: ['FR', 'MC', 'AD'] },
      phone_number_collection: { enabled: true },
      shipping_options: [{ shipping_rate: 'shr_1Uk9G8K4x9OfvpjaYvYbydhu' }],
    });
    expect(localStorage.getItem('lecart-delivery')).toBeNull();
  });

  test('sends only the selected rate and the pickup point metadata', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const { createCheckoutSession, delivery } = setup({ ...marionConfig, deliveryMethods: [relay] });
    warnSpy.mockRestore();
    delivery.setPickupPoint(point);

    await createCheckoutSession({ items });

    const body = lastRequestBody();
    const cartId = new URL(body.success_url).searchParams.get('cart_id');
    expect(body.shipping_options).toEqual([{ shipping_rate: 'shr_relay' }]);
    expect(body.metadata).toEqual({
      cart_id: cartId,
      delivery_method: 'mondial-relay',
      pickup_point_carrier: 'Mondial Relay',
      pickup_point_id: '066974',
      pickup_point_country: 'FR',
      pickup_point_name: 'AGENCE MONDIAL RELAY',
      pickup_point_address: '9 AVENUE ANTOINE PINAY, 59510 HEM, FR',
    });
    // Le reste de la requête ne change pas
    expect(body.shipping_address_collection).toEqual({ allowed_countries: ['FR', 'MC', 'AD'] });
    expect(body.phone_number_collection).toEqual({ enabled: true });
    // Aucune clé écrasée par lecart-cloud
    ['origin', 'timestamp', 'created_by', 'environment', 'version'].forEach(key => {
      expect(body.metadata).not.toHaveProperty(key);
    });
  });

  test('does not create a session when the pickup point is missing', async () => {
    const { createCheckoutSession } = setup({
      lecartApiKey: 'key',
      checkoutEndpoint: 'https://api.example.com/create-checkout',
      deliveryMethods: [relay],
    });

    await createCheckoutSession({ items });

    expect(global.fetch).not.toHaveBeenCalled();
    expect(document.querySelector('.lecart-loading-overlay')).toBeNull();
    expect(document.querySelector('.lecart-notification-error')!.textContent).toContain('delivery.pickupPointRequired');
  });
});
