/**
 * Interface de livraison du panier : choix du mode, rappel du point relais choisi
 * et couche plein écran du sélecteur de points relais.
 * Rien n'est créé tant que l'option deliveryMethods n'est pas renseignée.
 */
import type { LeCartConfig } from '../core/config';
import { t, getCurrentLanguage } from '../i18n';
import { formatCurrency } from '../utils/format';
import { el, trapTab } from '../utils/dom';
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
  formatPickupAddress,
  allowsPickupFallback,
  usePickupFallback,
  isPickupFallbackActive,
  getPickupCarrier,
  getPickupLoadTimeout
} from '../delivery';
import { DeliveryMethod, PickupPoint, PickupPointProvider } from '../delivery/types';
import { createMondialRelayProvider } from '../delivery/mondial-relay';

interface ProviderSlot {
  provider: PickupPointProvider;
  container: HTMLElement;
  mounted: Promise<void> | null;
  ready: boolean;
}

// Événement émis sur document quand le sélecteur ne se charge pas (pour un suivi d'audience, par exemple)
export const PICKUP_ERROR_EVENT = 'lecart:pickup-point-error';

let cartElement: HTMLElement | null = null;
let config: LeCartConfig;
let onChange: () => void = () => {};
let layer: HTMLElement | null = null;
let pendingPoint: PickupPoint | null = null;
let showRequiredError = false;
// Élément qui a ouvert le sélecteur, pour lui rendre le focus à la fermeture
let pickerOpener: HTMLElement | null = null;
const slots: Record<string, ProviderSlot> = {};

export function initDeliveryUI(cartEl: HTMLElement, configObj: LeCartConfig, changeCallback: () => void): void {
  cartElement = cartEl;
  config = configObj;
  onChange = changeCallback;
}

function formatPrice(price: number): string {
  return price === 0 ? t('delivery.free') : formatCurrency(price, config.currency || 'EUR');
}

// --- Section « Livraison » du pied de panier ---

// Identifie le contrôle de la section qui a le focus, pour le retrouver après le rendu
function currentSectionFocus(section: HTMLElement): string | null {
  const active = document.activeElement as HTMLElement | null;
  if (!active || !section.contains(active)) return null;
  if (active instanceof HTMLInputElement && active.type === 'radio') return `radio:${active.value}`;
  return active.classList.contains('lecart-pickup-change') || active.classList.contains('lecart-pickup-choose')
    ? 'pickup-button'
    : null;
}

function restoreSectionFocus(section: HTMLElement, focus: string | null): void {
  if (!focus) return;
  let target: HTMLElement | null = null;
  if (focus.indexOf('radio:') === 0) {
    const value = focus.slice('radio:'.length);
    target = Array.from(section.querySelectorAll<HTMLInputElement>('input[type="radio"]')).find(input => input.value === value) || null;
  } else {
    target = section.querySelector<HTMLElement>('.lecart-pickup-change, .lecart-pickup-choose');
  }
  if (target) target.focus();
}

export function renderDeliverySection(): void {
  if (!cartElement || !isDeliveryEnabled()) return;

  const footer = cartElement.querySelector('.lecart-footer');
  if (!footer) return;

  let section = footer.querySelector('.lecart-delivery') as HTMLElement | null;
  if (!section) {
    section = el('div', 'lecart-delivery');
    footer.insertBefore(section, footer.firstChild);
  }
  const focus = currentSectionFocus(section);
  section.textContent = '';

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
    if (showRequiredError && !isDeliveryReady()) {
      const error = el('div', 'lecart-delivery-error', t('delivery.pickupPointRequired'));
      error.setAttribute('role', 'alert');
      section.appendChild(error);
    }
  }

  restoreSectionFocus(section, focus);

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
  } else if (isPickupFallbackActive()) {
    // Repli : le client paie sans point relais, il peut encore réessayer le sélecteur
    const info = el('div', 'lecart-pickup-point lecart-pickup-point-fallback');
    info.appendChild(el('div', 'lecart-pickup-point-label', t('delivery.pickupPoint')));
    info.appendChild(el('div', 'lecart-pickup-point-name', t('delivery.fallbackName')));
    info.appendChild(el('div', 'lecart-pickup-point-address', t('delivery.fallbackHint')));
    summary.appendChild(info);

    const choose = el('button', 'lecart-pickup-change', t('delivery.choosePickupPoint'));
    choose.type = 'button';
    choose.addEventListener('click', openPickupPicker);
    summary.appendChild(choose);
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
  backdrop.addEventListener('click', () => closePickupPicker());

  const dialog = el('div', 'lecart-pickup-dialog');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'lecart-pickup-title');

  const header = el('div', 'lecart-pickup-header');
  const title = el('h3', undefined, t('delivery.pickerTitle'));
  title.id = 'lecart-pickup-title';
  const close = el('button', 'lecart-pickup-close', '×');
  close.type = 'button';
  close.setAttribute('aria-label', t('delivery.close'));
  close.addEventListener('click', () => closePickupPicker());
  header.appendChild(title);
  header.appendChild(close);

  const body = el('div', 'lecart-pickup-body');
  const status = el('div', 'lecart-pickup-status');
  status.setAttribute('role', 'status');
  status.appendChild(el('div', 'lecart-pickup-status-message'));
  status.appendChild(el('div', 'lecart-pickup-status-actions'));
  body.appendChild(status);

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

  return root;
}

export function isPickerOpen(): boolean {
  return !!layer && !layer.hidden;
}

// Garde la tabulation dans le sélecteur ouvert (appelé par le gestionnaire clavier du panier)
export function trapPickerFocus(event: KeyboardEvent): void {
  const dialog = layer && layer.querySelector('.lecart-pickup-dialog') as HTMLElement | null;
  if (dialog) trapTab(event, dialog);
}

// Textes du sélecteur après un changement de langue
export function refreshDeliveryTexts(): void {
  if (!layer) return;
  const title = layer.querySelector('#lecart-pickup-title');
  if (title) title.textContent = t('delivery.pickerTitle');
  const close = layer.querySelector('.lecart-pickup-close');
  if (close) close.setAttribute('aria-label', t('delivery.close'));
  const confirm = layer.querySelector('.lecart-pickup-confirm');
  if (confirm) confirm.textContent = t('delivery.confirmPickupPoint');
  if (isPickerOpen()) updateSelectionPreview();
}

interface StatusAction {
  label: string;
  className: string;
  onClick: () => void;
}

function setStatus(message: string, isError = false, actions: StatusAction[] = []): void {
  const status = layer && layer.querySelector('.lecart-pickup-status') as HTMLElement | null;
  if (!status) return;
  const text = status.querySelector('.lecart-pickup-status-message') as HTMLElement;
  const buttons = status.querySelector('.lecart-pickup-status-actions') as HTMLElement;
  text.textContent = message;
  buttons.textContent = '';
  actions.forEach(action => {
    const button = el('button', action.className, action.label);
    button.type = 'button';
    button.addEventListener('click', action.onClick);
    buttons.appendChild(button);
  });
  status.className = 'lecart-pickup-status' + (isError ? ' lecart-pickup-status-error' : '');
  status.setAttribute('role', isError ? 'alert' : 'status');
  status.hidden = message === '';
}

function updateSelectionPreview(): void {
  if (!layer) return;
  const preview = layer.querySelector('.lecart-pickup-selection') as HTMLElement;
  const confirm = layer.querySelector('.lecart-pickup-confirm') as HTMLButtonElement;
  preview.textContent = '';
  if (pendingPoint) {
    preview.appendChild(el('div', 'lecart-pickup-point-name', pendingPoint.name));
    preview.appendChild(el('div', 'lecart-pickup-point-address', formatPickupAddress(pendingPoint)));
  } else {
    preview.appendChild(el('div', 'lecart-pickup-hint', t('delivery.noPickupPointSelected')));
  }
  confirm.disabled = !pendingPoint;
}

// Promesse rejetée si le sélecteur n'est pas prêt dans le délai imparti
function withTimeout(promise: Promise<void>, ms: number): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`LeCart: the pickup point selector did not load within ${ms} ms`)), ms);
    promise.then(
      () => { clearTimeout(timer); resolve(); },
      (error) => { clearTimeout(timer); reject(error); }
    );
  });
}

function reportLoadError(method: DeliveryMethod, error: unknown): void {
  try {
    document.dispatchEvent(new CustomEvent(PICKUP_ERROR_EVENT, {
      detail: {
        method: method.id,
        carrier: getPickupCarrier(method),
        message: error instanceof Error ? error.message : String(error)
      }
    }));
  } catch {
    // CustomEvent indisponible : le suivi est facultatif
  }
}

function showLoadError(method: DeliveryMethod): void {
  const actions: StatusAction[] = [{
    label: t('delivery.retry'),
    className: 'lecart-pickup-retry',
    onClick: () => openPickupPicker()
  }];
  if (allowsPickupFallback(method)) {
    actions.push({
      label: t('delivery.continueWithoutPickupPoint'),
      className: 'lecart-pickup-fallback',
      onClick: () => {
        if (usePickupFallback(t('delivery.fallbackName'))) {
          showRequiredError = false;
          closePickupPicker();
          onChange();
        }
      }
    });
  }
  setStatus(t('delivery.loadError'), true, actions);
  const retry = layer && layer.querySelector('.lecart-pickup-retry') as HTMLElement | null;
  if (retry) retry.focus();
}

export function openPickupPicker(): void {
  const method = getSelectedMethod();
  if (!cartElement || !method || !requiresPickupPoint(method)) return;

  if (!layer) {
    layer = createLayer();
    cartElement.appendChild(layer);
  }

  if (layer.hidden) {
    const active = document.activeElement;
    pickerOpener = active instanceof HTMLElement && active !== document.body ? active : null;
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
    const mount = Promise.resolve()
      .then(() => currentSlot.provider.mount(currentSlot.container, {
        countries,
        country,
        postalCode: current ? current.postalCode : undefined,
        language: getCurrentLanguage(),
        onSelect: (point) => {
          pendingPoint = point;
          updateSelectionPreview();
        }
      }));

    currentSlot.mounted = withTimeout(mount, getPickupLoadTimeout(method))
      .then(() => {
        currentSlot.ready = true;
        setStatus('');
        if (currentSlot.provider.onVisible) currentSlot.provider.onVisible(currentSlot.container);
      })
      .catch((error) => {
        console.error('LeCart: Failed to load the pickup point selector', error);
        // Nouveau conteneur : un chargement qui aboutirait trop tard écrit dans un élément détaché
        const fresh = el('div', 'lecart-pickup-provider');
        fresh.dataset.methodId = method.id;
        fresh.hidden = currentSlot.container.hidden;
        currentSlot.container.replaceWith(fresh);
        currentSlot.container = fresh;
        currentSlot.mounted = null;
        currentSlot.ready = false;
        reportLoadError(method, error);
        if (isPickerOpen() && getSelectedMethod() === method) {
          showLoadError(method);
        }
      });
  } else if (slot.ready) {
    setStatus('');
    if (slot.provider.onVisible) slot.provider.onVisible(slot.container);
  } else {
    setStatus(t('delivery.loading'));
  }
}

export function closePickupPicker(restoreFocus = true): void {
  if (!layer || layer.hidden) return;
  layer.hidden = true;
  pendingPoint = null;
  const opener = pickerOpener;
  pickerOpener = null;
  if (restoreFocus && cartElement) {
    // L'élément d'origine a pu être redessiné : à défaut, le bouton du point relais ou celui du paiement
    const target = opener && document.contains(opener)
      ? opener
      : cartElement.querySelector<HTMLElement>('.lecart-pickup-change, .lecart-pickup-choose, .lecart-checkout-btn');
    if (target) target.focus();
  }
}

function confirmPickupPoint(): void {
  if (!pendingPoint) return;
  setPickupPoint(pendingPoint);
  showRequiredError = false;
  closePickupPicker(false);
  onChange();
  const target = cartElement && cartElement.querySelector<HTMLElement>('.lecart-pickup-change, .lecart-checkout-btn');
  if (target) target.focus();
}
