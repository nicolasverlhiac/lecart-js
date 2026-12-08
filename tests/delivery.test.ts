// File: tests/delivery.test.ts

import { DeliveryMethod, PickupPoint } from '../src/delivery/types';

jest.mock('../src/utils/load-resource', () => ({
  loadScript: jest.fn(() => Promise.resolve()),
  loadStylesheet: jest.fn(),
}));

const relay: DeliveryMethod = {
  id: 'mondial-relay',
  label: 'Point relais Mondial Relay',
  shippingRate: 'shr_relay',
  price: 4.9,
  pickupPoint: { provider: 'mondial-relay', brand: 'BDTEST', countries: ['FR', 'MC'] },
};

const home: DeliveryMethod = {
  id: 'home',
  label: 'Colissimo',
  shippingRate: 'shr_home',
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

function loadDelivery() {
  jest.resetModules();
  return require('../src/delivery') as typeof import('../src/delivery');
}

describe('Delivery state', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  describe('Configuration', () => {
    test('is disabled when deliveryMethods is absent or empty', () => {
      const delivery = loadDelivery();
      delivery.initDelivery({});
      expect(delivery.isDeliveryEnabled()).toBe(false);
      expect(delivery.isDeliveryReady()).toBe(true);
      expect(delivery.getDeliveryCheckoutData()).toBeNull();

      delivery.initDelivery({ deliveryMethods: [] });
      expect(delivery.isDeliveryEnabled()).toBe(false);
      expect(localStorage.getItem('lecart-delivery')).toBeNull();
    });

    test('rejects invalid methods', () => {
      const delivery = loadDelivery();
      expect(() => delivery.initDelivery({ deliveryMethods: {} as any })).toThrow('must be an array');
      expect(() => delivery.initDelivery({ deliveryMethods: [null as any] })).toThrow('must be an object');
      expect(() => delivery.initDelivery({ deliveryMethods: [{ ...home, id: '' }] })).toThrow('id is required');
      expect(() => delivery.initDelivery({ deliveryMethods: [{ ...home, label: '' }] })).toThrow('label is required');
      expect(() => delivery.initDelivery({ deliveryMethods: [{ ...home, shippingRate: 'price_123' }] })).toThrow('shr_');
      expect(() => delivery.initDelivery({ deliveryMethods: [home, { ...relay, id: 'home' }] })).toThrow('more than once');
      expect(() => delivery.initDelivery({
        deliveryMethods: [{ ...relay, pickupPoint: { provider: 'mondial-relay', brand: ' ' } }],
      })).toThrow('brand');
      expect(() => delivery.initDelivery({
        deliveryMethods: [{ ...relay, pickupPoint: { provider: 'colissimo' as any } }],
      })).toThrow('mount()');
    });

    test('accepts a custom provider object', () => {
      const delivery = loadDelivery();
      const provider = { carrier: 'Test', mount: jest.fn() };
      delivery.initDelivery({ deliveryMethods: [{ ...relay, pickupPoint: { provider } }] });
      expect(delivery.isDeliveryEnabled()).toBe(true);
      expect(delivery.getPickupCountries(delivery.getSelectedMethod()!)).toEqual(['FR']);
    });
  });

  describe('Selection', () => {
    test('selects the first method by default and requires a pickup point', () => {
      const delivery = loadDelivery();
      delivery.initDelivery({ deliveryMethods: [relay, home] });

      expect(delivery.getSelectedMethod()!.id).toBe('mondial-relay');
      expect(delivery.getDeliveryMethods()).toHaveLength(2);
      expect(delivery.isDeliveryReady()).toBe(false);

      delivery.setPickupPoint(point);
      expect(delivery.isDeliveryReady()).toBe(true);
      expect(delivery.getPickupPoint()).toEqual(point);
    });

    test('a home delivery method needs no pickup point', () => {
      const delivery = loadDelivery();
      delivery.initDelivery({ deliveryMethods: [relay, home] });

      delivery.selectDeliveryMethod('home');
      expect(delivery.isDeliveryReady()).toBe(true);
      expect(delivery.getPickupPoint()).toBeNull();

      // Ignoré : le mode à domicile n'a pas de point relais, et un ID inconnu ne change rien
      delivery.setPickupPoint(point);
      delivery.selectDeliveryMethod('unknown');
      expect(delivery.getSelectedMethod()!.id).toBe('home');
      expect(delivery.getPickupPoint()).toBeNull();
    });

    test('rejects a point outside the allowed countries and clears on null', () => {
      const delivery = loadDelivery();
      delivery.initDelivery({ deliveryMethods: [relay] });

      delivery.setPickupPoint({ ...point, country: 'BE' });
      expect(delivery.getPickupPoint()).toBeNull();

      delivery.setPickupPoint({ ...point, country: 'mc' });
      expect(delivery.getPickupPoint()!.country).toBe('MC');

      delivery.setPickupPoint(null);
      expect(delivery.getPickupPoint()).toBeNull();
    });

    test('restores the choice from localStorage', () => {
      let delivery = loadDelivery();
      delivery.initDelivery({ deliveryMethods: [relay, home] });
      delivery.setPickupPoint(point);
      delivery.selectDeliveryMethod('home');

      delivery = loadDelivery();
      delivery.initDelivery({ deliveryMethods: [relay, home] });
      expect(delivery.getSelectedMethod()!.id).toBe('home');
      delivery.selectDeliveryMethod('mondial-relay');
      expect(delivery.getPickupPoint()).toEqual(point);
    });

    test('ignores stored data that no longer matches the configuration', () => {
      localStorage.setItem('lecart-delivery', JSON.stringify({
        methodId: 'removed',
        pickupPoints: { 'mondial-relay': { ...point, country: 'ES' }, removed: point },
        expiry: Date.now() + 60000,
      }));
      const delivery = loadDelivery();
      delivery.initDelivery({ deliveryMethods: [relay, home] });
      expect(delivery.getSelectedMethod()!.id).toBe('mondial-relay');
      expect(delivery.getPickupPoint()).toBeNull();
    });

    test('drops an expired or unreadable choice', () => {
      localStorage.setItem('lecart-delivery', JSON.stringify({
        methodId: 'home', pickupPoints: {}, expiry: Date.now() - 1000,
      }));
      let delivery = loadDelivery();
      delivery.initDelivery({ deliveryMethods: [relay, home] });
      expect(delivery.getSelectedMethod()!.id).toBe('mondial-relay');
      expect(localStorage.getItem('lecart-delivery')).toBeNull();

      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      localStorage.setItem('lecart-delivery', '{not json');
      delivery = loadDelivery();
      delivery.initDelivery({ deliveryMethods: [relay, home] });
      expect(delivery.getSelectedMethod()!.id).toBe('mondial-relay');
      expect(errorSpy).toHaveBeenCalled();
      errorSpy.mockRestore();
    });

    test('keeps working when localStorage is unavailable', () => {
      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      const setItem = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('quota');
      });
      const delivery = loadDelivery();
      delivery.initDelivery({ deliveryMethods: [relay] });
      delivery.setPickupPoint(point);
      expect(delivery.getPickupPoint()).toEqual(point);
      expect(errorSpy).toHaveBeenCalled();
      setItem.mockRestore();
      errorSpy.mockRestore();
    });
  });

  describe('Checkout data', () => {
    test('sends the selected rate and the pickup point as flat metadata', () => {
      const delivery = loadDelivery();
      delivery.initDelivery({ deliveryMethods: [relay, home] });
      delivery.setPickupPoint({ ...point, name: '  AGENCE   MONDIAL RELAY ', address2: 'ZI  NORD ' });

      expect(delivery.getDeliveryCheckoutData()).toEqual({
        shippingRate: 'shr_relay',
        metadata: {
          delivery_method: 'mondial-relay',
          pickup_point_carrier: 'Mondial Relay',
          pickup_point_id: '066974',
          pickup_point_country: 'FR',
          pickup_point_name: 'AGENCE MONDIAL RELAY',
          pickup_point_address: '9 AVENUE ANTOINE PINAY, ZI NORD, 59510 HEM, FR',
        },
      });
    });

    test('truncates metadata values to 500 characters', () => {
      const delivery = loadDelivery();
      delivery.initDelivery({ deliveryMethods: [relay] });
      delivery.setPickupPoint({ ...point, name: 'x'.repeat(800) });
      const data = delivery.getDeliveryCheckoutData()!;
      expect(data.metadata.pickup_point_name).toHaveLength(500);
      Object.keys(data.metadata).forEach(key => expect(key.length).toBeLessThanOrEqual(40));
    });

    test('sends only the method for home delivery', () => {
      const delivery = loadDelivery();
      delivery.initDelivery({ deliveryMethods: [relay, home] });
      delivery.selectDeliveryMethod('home');
      expect(delivery.getDeliveryCheckoutData()).toEqual({
        shippingRate: 'shr_home',
        metadata: { delivery_method: 'home' },
      });
    });
  });
});

describe('Mondial Relay provider', () => {
  let picker: jest.Mock;
  let trigger: jest.Mock;
  let jq: any;

  beforeEach(() => {
    jest.clearAllMocks();
    document.body.innerHTML = '';
    picker = jest.fn();
    trigger = jest.fn();
    jq = jest.fn(() => ({ MR_ParcelShopPicker: picker, trigger }));
    jq.fn = { MR_ParcelShopPicker: picker };
    (window as any).jQuery = jq;
    (window as any).L = {};
  });

  afterEach(() => {
    delete (window as any).jQuery;
    delete (window as any).L;
    delete (window as any).$;
  });

  test('maps the widget data to a pickup point', () => {
    const { toPickupPoint } = require('../src/delivery/mondial-relay');
    expect(toPickupPoint({
      ID: '066974', Nom: 'AGENCE MONDIAL RELAY ', Adresse1: '9 AVENUE ANTOINE PINAY ', Adresse2: '',
      CP: '59510', Ville: 'HEM', Pays: 'fr', HoursHtmlTable: '<table></table>',
    })).toEqual({ ...point });
    expect(toPickupPoint({ ID: '1', Nom: 'A', Adresse1: 'B', Adresse2: ' C ', CP: '1', Ville: 'V', Pays: 'FR' }).address2).toBe('C');
    expect(toPickupPoint({ ID: '', Nom: '', Adresse1: '', Adresse2: '', CP: '', Ville: '', Pays: '' })).toBeNull();
    expect(toPickupPoint(null)).toBeNull();
    expect(toPickupPoint({ ID: '5', Nom: null, Pays: 'FR' }).name).toBe('');
  });

  test('mounts the widget with the configured options', async () => {
    const { createMondialRelayProvider } = require('../src/delivery/mondial-relay');
    const { loadScript } = require('../src/utils/load-resource');
    const provider = createMondialRelayProvider({
      provider: 'mondial-relay', brand: 'BDTEST', deliveryMode: '24L', resultsCount: 10,
    });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const onSelect = jest.fn();

    provider.onVisible!(container); // avant le montage : sans effet
    expect(trigger).not.toHaveBeenCalled();

    await provider.mount(container, {
      countries: ['FR', 'MC'], country: 'FR', postalCode: '33000', language: 'fr', onSelect,
    });

    expect(provider.carrier).toBe('Mondial Relay');
    expect(loadScript).not.toHaveBeenCalled(); // jQuery, Leaflet et le widget déjà présents
    expect(container.querySelector('.lecart-mr-widget')).not.toBeNull();
    const target = container.querySelector('input[type="hidden"]') as HTMLInputElement;

    const options = picker.mock.calls[0][0];
    expect(options).toMatchObject({
      Target: `#${target.id}`,
      Brand: 'BDTEST  ',
      Country: 'FR',
      AllowedCountries: 'FR,MC',
      PostCode: '33000',
      ColLivMod: '24L',
      NbResults: '10',
      Responsive: true,
    });

    options.OnParcelShopSelected({ ID: '066974', Nom: 'AGENCE', Adresse1: 'A', Adresse2: '', CP: '59510', Ville: 'HEM', Pays: 'FR' });
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: '066974', carrier: 'Mondial Relay' }));
    options.OnParcelShopSelected({ ID: '' });
    expect(onSelect).toHaveBeenLastCalledWith(null);

    provider.onVisible!(container);
    expect(trigger).toHaveBeenCalledWith('MR_RebindMap');
  });

  test('clears the selection when a new search no longer shows it', async () => {
    jest.useFakeTimers();
    const { createMondialRelayProvider } = require('../src/delivery/mondial-relay');
    const provider = createMondialRelayProvider({ provider: 'mondial-relay', brand: 'BDTEST' });
    const container = document.createElement('div');
    const onSelect = jest.fn();
    await provider.mount(container, { countries: ['FR'], country: 'FR', language: 'fr', onSelect });
    const options = picker.mock.calls[0][0];
    const widget = container.querySelector('.lecart-mr-widget')!;

    // Chargement de résultats supplémentaires : le point surligné reste, rien ne change
    widget.innerHTML = '<div class="PR-Selected"></div>';
    options.OnSearchSuccess({ PRList: [] });
    jest.runAllTimers();
    expect(onSelect).not.toHaveBeenCalled();

    // Nouvelle recherche ou aucun résultat : plus de point surligné
    widget.innerHTML = '<div></div>';
    options.OnSearchSuccess({ PRList: [] });
    jest.runAllTimers();
    expect(onSelect).toHaveBeenLastCalledWith(null);
    options.OnNoResultReturned();
    jest.runAllTimers();
    expect(onSelect).toHaveBeenCalledTimes(2);
    jest.useRealTimers();
  });

  describe('postal code typed in the city field', () => {
    async function mountForm(countryValue = 'FR') {
      const { createMondialRelayProvider } = require('../src/delivery/mondial-relay');
      const provider = createMondialRelayProvider({ provider: 'mondial-relay', brand: 'BDTEST' });
      const container = document.createElement('div');
      document.body.appendChild(container);
      await provider.mount(container, { countries: ['FR', 'BE'], country: 'FR', language: 'fr', onSelect: jest.fn() });

      // Formulaire construit par le widget après son initialisation
      const widget = container.querySelector('.lecart-mr-widget')!;
      widget.innerHTML = `
        <div class="MRW-Search">
          <input type="text" class="Arg1" value="${countryValue}">
          <input type="text" id="MRW-inputCP" class="Arg2" value="">
          <input type="text" id="MRW-inputCity" class="iArg0" value="">
          <div class="PR-AutoCplCity" style="display: block;"></div>
        </div>`;
      const field = (selector: string) => widget.querySelector(selector) as HTMLInputElement;
      return { widgetId: widget.id, city: field('.iArg0'), postalCode: field('.Arg2'), suggestions: widget.querySelector('.PR-AutoCplCity') as HTMLElement };
    }

    function type(input: HTMLInputElement, value: string) {
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }

    test('moves a postal code to the postal code field and searches', async () => {
      const { widgetId, city, postalCode, suggestions } = await mountForm('BE');
      suggestions.innerHTML = '<div class="PR-City">x</div>';

      type(city, ' 33 750 ');

      expect(postalCode.value).toBe('33750');
      expect(city.value).toBe('');
      expect(suggestions.innerHTML).toBe('');
      expect(suggestions.style.display).toBe('none');
      expect(jq).toHaveBeenLastCalledWith(`#${widgetId}`);
      expect(trigger).toHaveBeenCalledWith('MR_DoSearch', ['33750', 'BE']);
    });

    test('falls back to the configured country', async () => {
      const { city } = await mountForm('');
      type(city, '33750');
      expect(trigger).toHaveBeenCalledWith('MR_DoSearch', ['33750', 'FR']);
    });

    test('leaves city names, partial codes and the postal code field alone', async () => {
      const { city, postalCode, suggestions } = await mountForm();

      ['Sain', 'Saint-Émilion', '3375', '337501', 'F33750'].forEach(value => type(city, value));
      type(postalCode, '33750');

      expect(city.value).toBe('F33750');
      expect(postalCode.value).toBe('33750');
      expect(suggestions.style.display).toBe('block');
      expect(trigger).not.toHaveBeenCalled();
    });

    test('does nothing when the widget has no postal code field', async () => {
      const { city, postalCode } = await mountForm();
      postalCode.remove();
      type(city, '33750');
      expect(city.value).toBe('33750');
      expect(trigger).not.toHaveBeenCalled();
    });
  });

  test('uses defaults and keeps a long brand code unchanged', async () => {
    const { createMondialRelayProvider } = require('../src/delivery/mondial-relay');
    const provider = createMondialRelayProvider({ provider: 'mondial-relay', brand: 'ABCDEFGHIJ' });
    await provider.mount(document.createElement('div'), {
      countries: ['FR'], country: 'FR', language: 'fr', onSelect: jest.fn(),
    });
    expect(picker.mock.calls[0][0]).toMatchObject({ Brand: 'ABCDEFGHIJ', PostCode: '', ColLivMod: '24R', NbResults: '7' });
  });

  test('loads missing dependencies and restores an existing $', async () => {
    const { createMondialRelayProvider, MONDIAL_RELAY_SCRIPTS } = require('../src/delivery/mondial-relay');
    const { loadScript, loadStylesheet } = require('../src/utils/load-resource');
    const noConflict = jest.fn();
    const otherDollar = () => 'other';
    delete (window as any).jQuery;
    delete (window as any).L;
    (window as any).$ = otherDollar;
    jq.fn = {};
    jq.noConflict = noConflict;

    (loadScript as jest.Mock).mockImplementation((url: string) => {
      if (url === MONDIAL_RELAY_SCRIPTS.jquery.src) (window as any).jQuery = jq;
      if (url === MONDIAL_RELAY_SCRIPTS.widget.src) jq.fn.MR_ParcelShopPicker = picker;
      return Promise.resolve();
    });

    const provider = createMondialRelayProvider({
      provider: 'mondial-relay', brand: 'BDTEST', scripts: { widget: MONDIAL_RELAY_SCRIPTS.widget.src },
    });
    await provider.mount(document.createElement('div'), {
      countries: ['FR'], country: 'FR', language: 'fr', onSelect: jest.fn(),
    });

    // Ressources par défaut chargées avec leur empreinte SRI, et le délai par défaut
    expect(loadScript).toHaveBeenCalledWith(MONDIAL_RELAY_SCRIPTS.jquery.src,
      { integrity: MONDIAL_RELAY_SCRIPTS.jquery.integrity, timeoutMs: 20000 });
    expect(loadScript).toHaveBeenCalledWith(MONDIAL_RELAY_SCRIPTS.leafletJs.src,
      { integrity: MONDIAL_RELAY_SCRIPTS.leafletJs.integrity, timeoutMs: 20000 });
    expect(loadScript).toHaveBeenCalledWith(MONDIAL_RELAY_SCRIPTS.widget.src,
      { integrity: undefined, timeoutMs: 20000 });
    expect(loadStylesheet).toHaveBeenCalledWith(MONDIAL_RELAY_SCRIPTS.leafletCss.src,
      { integrity: MONDIAL_RELAY_SCRIPTS.leafletCss.integrity });
    expect(MONDIAL_RELAY_SCRIPTS.jquery.integrity).toMatch(/^sha384-/);
    expect(noConflict).toHaveBeenCalled();
    expect(picker).toHaveBeenCalled();
  });
});

describe('Resource loader', () => {
  test('loads a script once and rejects on error', async () => {
    const actual = jest.requireActual('../src/utils/load-resource');
    document.head.innerHTML = '';

    const first = actual.loadScript('https://example.com/a.js');
    const second = actual.loadScript('https://example.com/a.js');
    expect(first).toBe(second);
    const script = document.head.querySelector('script[src="https://example.com/a.js"]') as HTMLScriptElement;
    script.onload!(new Event('load'));
    await expect(first).resolves.toBeUndefined();

    const failing = actual.loadScript('https://example.com/b.js');
    const failingScript = document.head.querySelector('script[src="https://example.com/b.js"]') as HTMLScriptElement;
    failingScript.onerror!(new Event('error'));
    await expect(failing).rejects.toThrow('failed to load');
    expect(document.head.querySelector('script[src="https://example.com/b.js"]')).toBeNull();
    // Nouvel essai possible après un échec
    expect(actual.loadScript('https://example.com/b.js')).not.toBe(failing);

    actual.loadStylesheet('https://example.com/a.css');
    actual.loadStylesheet('https://example.com/a.css');
    expect(document.head.querySelectorAll('link[href="https://example.com/a.css"]')).toHaveLength(1);
  });
});
