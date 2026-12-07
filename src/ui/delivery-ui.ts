/**
 * Interface de livraison du panier : choix du mode, rappel du point relais choisi
 * et couche plein écran du sélecteur de points relais.
 * Rien n'est créé tant que l'option deliveryMethods n'est pas renseignée.
 */
import { LeCartConfig } from '../core';
import { t } from '../i18n';
import { formatCurrency } from '../utils/format';
import {
  isDeliveryEnabled,
  getDeliveryMethods,
  getSelectedMethod,
  selectDeliveryMethod,
  requiresPickupPoint,
  getPickupCountries,
  getPickupPoint,
  setPickupPoint,
  isDeliveryReady,
  formatPickupAddress
} from '../delivery';
import { DeliveryMethod, PickupPoint, PickupPointProvider } from '../delivery/types';
import { createMondialRelayProvider } from '../delivery/mondial-relay';

interface ProviderSlot {
  provider: PickupPointProvider;
  container: HTMLElement;
  mounted: Promise<void> | null;
  ready: boolean;
}

let cartElement: HTMLElement | null = null;
let config: LeCartConfig;
let onChange: () => void = () => {};
let layer: HTMLElement | null = null;
let pendingPoint: PickupPoint | null = null;
let showRequiredError = false;
const slots: Record<string, ProviderSlot> = {};

export function initDeliveryUI(cartEl: HTMLElement, configObj: LeCartConfig, changeCallback: () => void): void {
  cartElement = cartEl;
  config = configObj;
  onChange = changeCallback;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function formatPrice(price: number): string {
  return price === 0 ? t('delivery.free') : formatCurrency(price, config.currency || 'EUR');
}

// --- Section « Livraison » du pied de panier ---

export function renderDeliverySection(): void {
  if (!cartElement || !isDeliveryEnabled()) return;

  const footer = cartElement.querySelector('.lecart-footer');
  if (!footer) return;

  let section = footer.querySelector('.lecart-delivery') as HTMLElement | null;
  if (!section) {
    section = el('div', 'lecart-delivery');
    footer.insertBefore(section, footer.firstChild);
  }
  section.innerHTML = '';

  section.appendChild(el('div', 'lecart-delivery-title', t('delivery.title')));

  const methods = getDeliveryMethods();
  const selected = getSelectedMethod();

  if (methods.length > 1) {
    const list = el('div', 'lecart-delivery-methods');
    list.setAttribute('role', 'radiogroup');
    list.setAttribute('aria-label', t('delivery.title'));
    methods.forEach(method => list.appendChild(buildMethodOption(method, method === selected)));
    section.appendChild(list);
  } else if (selected) {
    const single = buildMethodRow(selected, el('div', 'lecart-delivery-method lecart-delivery-method-single'));
    section.appendChild(single);
  }

  if (requiresPickupPoint(selected)) {
    section.appendChild(buildPickupSummary());
    if (showRequiredError && !getPickupPoint()) {
      const error = el('div', 'lecart-delivery-error', t('delivery.pickupPointRequired'));
      error.setAttribute('role', 'alert');
      section.appendChild(error);
    }
  }

  const checkoutBtn = cartElement.querySelector('.lecart-checkout-btn');
  if (checkoutBtn) {
    if (isDeliveryReady()) {
      checkoutBtn.removeAttribute('aria-disabled');
    } else {
      checkoutBtn.setAttribute('aria-disabled', 'true');
    }
  }
}

function buildMethodRow(method: DeliveryMethod, row: HTMLElement): HTMLElement {
  const text = el('span', 'lecart-delivery-method-text');
  text.appendChild(el('span', 'lecart-delivery-method-label', method.label));
  if (method.description) {
    text.appendChild(el('span', 'lecart-delivery-method-description', method.description));
  }
  row.appendChild(text);
  if (typeof method.price === 'number') {
    row.appendChild(el('span', 'lecart-delivery-method-price', formatPrice(method.price)));
  }
  return row;
}

function buildMethodOption(method: DeliveryMethod, checked: boolean): HTMLElement {
  const label = el('label', 'lecart-delivery-method' + (checked ? ' lecart-delivery-method-selected' : ''));
  const input = el('input');
  input.type = 'radio';
  input.name = 'lecart-delivery-method';
  input.value = method.id;
  input.checked = checked;
  input.addEventListener('change', () => {
    selectDeliveryMethod(method.id);
    showRequiredError = false;
    onChange();
  });
  label.appendChild(input);
  return buildMethodRow(method, label);
}

function buildPickupSummary(): HTMLElement {
  const summary = el('div', 'lecart-pickup-summary');
  const point = getPickupPoint();

  if (point) {
    const info = el('div', 'lecart-pickup-point');
    info.appendChild(el('div', 'lecart-pickup-point-label', t('delivery.pickupPoint')));
    info.appendChild(el('div', 'lecart-pickup-point-name', point.name));
    info.appendChild(el('div', 'lecart-pickup-point-address', formatPickupAddress(point)));
    summary.appendChild(info);

    const change = el('button', 'lecart-pickup-change', t('delivery.changePickupPoint'));
    change.type = 'button';
    change.addEventListener('click', openPickupPicker);
    summary.appendChild(change);
  } else {
    const choose = el('button', 'lecart-pickup-choose', t('delivery.choosePickupPoint'));
    choose.type = 'button';
    choose.addEventListener('click', openPickupPicker);
    summary.appendChild(choose);
  }

  return summary;
}

// Paiement demandé sans point relais : message dans le panier et ouverture du sélecteur
export function handleDeliveryNotReady(): void {
  showRequiredError = true;
  renderDeliverySection();
  if (requiresPickupPoint(getSelectedMethod())) {
    openPickupPicker();
  }
}

// --- Couche du sélecteur de points relais ---

function getProvider(method: DeliveryMethod): PickupPointProvider {
  const pickup = method.pickupPoint!;
  return pickup.provider === 'mondial-relay'
    ? createMondialRelayProvider(pickup as any)
    : pickup.provider;
}

function createLayer(): HTMLElement {
  const root = el('div', 'lecart-pickup-layer');
  root.hidden = true;

  const backdrop = el('div', 'lecart-pickup-backdrop');
  backdrop.addEventListener('click', closePickupPicker);

  const dialog = el('div', 'lecart-pickup-dialog');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'lecart-pickup-title');

  const header = el('div', 'lecart-pickup-header');
  const title = el('h3', undefined, t('delivery.pickerTitle'));
  title.id = 'lecart-pickup-title';
  const close = el('button', 'lecart-pickup-close');
  close.type = 'button';
  close.innerHTML = '&times;';
  close.setAttribute('aria-label', t('delivery.close'));
  close.addEventListener('click', closePickupPicker);
  header.appendChild(title);
  header.appendChild(close);

  const body = el('div', 'lecart-pickup-body');
  body.appendChild(el('div', 'lecart-pickup-status'));

  const footer = el('div', 'lecart-pickup-footer');
  footer.appendChild(el('div', 'lecart-pickup-selection'));
  const confirm = el('button', 'lecart-pickup-confirm', t('delivery.confirmPickupPoint'));
  confirm.type = 'button';
  confirm.addEventListener('click', confirmPickupPoint);
  footer.appendChild(confirm);

  dialog.appendChild(header);
  dialog.appendChild(body);
  dialog.appendChild(footer);
  root.appendChild(backdrop);
  root.appendChild(dialog);

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && isPickerOpen()) {
      closePickupPicker();
    }
  });

  return root;
}

function isPickerOpen(): boolean {
  return !!layer && !layer.hidden;
}

function setStatus(message: string, isError = false): void {
  const status = layer && layer.querySelector('.lecart-pickup-status') as HTMLElement | null;
  if (!status) return;
  status.textContent = message;
  status.className = 'lecart-pickup-status' + (isError ? ' lecart-pickup-status-error' : '');
  status.hidden = message === '';
}

function updateSelectionPreview(): void {
  if (!layer) return;
  const preview = layer.querySelector('.lecart-pickup-selection') as HTMLElement;
  const confirm = layer.querySelector('.lecart-pickup-confirm') as HTMLButtonElement;
  preview.innerHTML = '';
  if (pendingPoint) {
    preview.appendChild(el('div', 'lecart-pickup-point-name', pendingPoint.name));
    preview.appendChild(el('div', 'lecart-pickup-point-address', formatPickupAddress(pendingPoint)));
  } else {
    preview.appendChild(el('div', 'lecart-pickup-hint', t('delivery.noPickupPointSelected')));
  }
  confirm.disabled = !pendingPoint;
}

export function openPickupPicker(): void {
  const method = getSelectedMethod();
  if (!cartElement || !method || !requiresPickupPoint(method)) return;

  if (!layer) {
    layer = createLayer();
    cartElement.appendChild(layer);
  }

  // Un conteneur par mode, gardé entre deux ouvertures pour conserver la recherche
  let slot = slots[method.id];
  if (!slot) {
    const container = el('div', 'lecart-pickup-provider');
    container.dataset.methodId = method.id;
    layer.querySelector('.lecart-pickup-body')!.appendChild(container);
    slot = slots[method.id] = { provider: getProvider(method), container, mounted: null, ready: false };
  }
  Object.keys(slots).forEach(id => {
    slots[id].container.hidden = id !== method.id;
  });

  pendingPoint = getPickupPoint();
  updateSelectionPreview();
  layer.hidden = false;
  (layer.querySelector('.lecart-pickup-close') as HTMLElement).focus();

  if (!slot.mounted) {
    const countries = getPickupCountries(method);
    const current = getPickupPoint();
    const country = current && countries.includes(current.country) ? current.country : countries[0];
    setStatus(t('delivery.loading'));

    const currentSlot = slot;
    slot.mounted = Promise.resolve()
      .then(() => currentSlot.provider.mount(currentSlot.container, {
        countries,
        country,
        postalCode: current ? current.postalCode : undefined,
        language: config.language || 'en',
        onSelect: (point) => {
          pendingPoint = point;
          updateSelectionPreview();
        }
      }))
      .then(() => {
        currentSlot.ready = true;
        setStatus('');
        if (currentSlot.provider.onVisible) currentSlot.provider.onVisible(currentSlot.container);
      })
      .catch((error) => {
        console.error('LeCart: Failed to load the pickup point selector', error);
        currentSlot.mounted = null;
        currentSlot.container.innerHTML = '';
        setStatus(t('delivery.loadError'), true);
      });
  } else if (slot.ready) {
    setStatus('');
    if (slot.provider.onVisible) slot.provider.onVisible(slot.container);
  } else {
    setStatus(t('delivery.loading'));
  }
}

export function closePickupPicker(): void {
  if (!layer || layer.hidden) return;
  layer.hidden = true;
  pendingPoint = null;
}

function confirmPickupPoint(): void {
  if (!pendingPoint) return;
  setPickupPoint(pendingPoint);
  showRequiredError = false;
  closePickupPicker();
  onChange();
}
