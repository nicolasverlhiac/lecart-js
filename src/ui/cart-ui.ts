import type { LeCartConfig } from '../core/config';
import { CartItem, MAX_QUANTITY, getItems, getCartTotal, getCartCount, updateItemQuantity, removeItem } from '../core/cart';
import { t } from '../i18n';
import { createCheckoutSession, resetAfterPageRestore } from '../api/stripe';
import { formatCurrency } from '../utils/format';
import { el, safeImageUrl, trapTab } from '../utils/dom';
import { cdnDistUrl } from '../version';
import { isDeliveryReady } from '../delivery';
import {
  initDeliveryUI,
  renderDeliverySection,
  handleDeliveryNotReady,
  closePickupPicker,
  isPickerOpen,
  trapPickerFocus,
  refreshDeliveryTexts
} from './delivery-ui';

let cartElement: HTMLElement | null = null;
let panelElement: HTMLElement | null = null;
let isInitialized = false;
let isOpen = false;
let config: LeCartConfig;
// Élément qui avait le focus avant l'ouverture du panier, pour le lui rendre à la fermeture
let lastFocus: HTMLElement | null = null;

export function initUI(configObj: LeCartConfig): void {
  config = configObj;

  loadStylesheet();

  createCartElements();
  if (cartElement) initDeliveryUI(cartElement, config, updateCartDisplay);
  updateCartBadges(); // Initialiser les bulles de quantité

  document.addEventListener('keydown', handleKeydown);
  // Retour depuis Stripe par le bouton Précédent : la page peut sortir du cache avec l'overlay affiché
  window.addEventListener('pageshow', (event: PageTransitionEvent) => {
    if (event.persisted) resetAfterPageRestore();
  });

  isInitialized = true;
}

function loadStylesheet(): void {
  if (document.getElementById('lecart-stylesheet')) return;

  const link = document.createElement('link');
  link.id = 'lecart-stylesheet';
  link.rel = 'stylesheet';
  link.href = config.cssPath || `${cdnDistUrl()}/lecart.css`;

  document.head.appendChild(link);
}

export function openCart(): void {
  if (!isInitialized || !cartElement) return;

  if (!isOpen) {
    const active = document.activeElement;
    lastFocus = active instanceof HTMLElement && active !== document.body ? active : null;
  }

  cartElement.classList.add('lecart-open');
  isOpen = true;

  updateCartDisplay();

  const closeBtn = cartElement.querySelector('.lecart-close') as HTMLElement | null;
  if (closeBtn) closeBtn.focus();
}

export function closeCart(): void {
  if (!isInitialized || !cartElement) return;

  closePickupPicker(false);
  cartElement.classList.remove('lecart-open');
  const wasOpen = isOpen;
  isOpen = false;

  if (wasOpen && lastFocus && document.contains(lastFocus)) {
    lastFocus.focus();
  }
  lastFocus = null;
}

function handleKeydown(event: KeyboardEvent): void {
  if (!isOpen || !cartElement) return;

  if (event.key === 'Escape') {
    if (isPickerOpen()) {
      closePickupPicker();
    } else {
      closeCart();
    }
    return;
  }

  if (event.key === 'Tab') {
    if (isPickerOpen()) {
      trapPickerFocus(event);
    } else if (panelElement) {
      trapTab(event, panelElement);
    }
  }
}

// Identifie l'élément d'un article qui a le focus, pour le retrouver après le rendu
function currentItemFocus(): { itemId: string; action: string } | null {
  const active = document.activeElement as HTMLElement | null;
  if (!active || !cartElement || !cartElement.contains(active)) return null;
  const item = active.closest('.lecart-item') as HTMLElement | null;
  const action = active.getAttribute('data-action');
  if (!item || !action || !item.dataset.itemId) return null;
  return { itemId: item.dataset.itemId, action };
}

function restoreItemFocus(focus: { itemId: string; action: string } | null, container: Element): void {
  if (!focus) return;
  const items = Array.from(container.querySelectorAll<HTMLElement>('.lecart-item'));
  const item = items.find(node => node.dataset.itemId === focus.itemId);
  const target = item
    ? item.querySelector<HTMLElement>(`[data-action="${focus.action}"]`)
    : (items[0] && items[0].querySelector<HTMLElement>('[data-action="remove"]')) || panelElement;
  if (target) target.focus();
}

export function updateCartDisplay(): void {
  if (!cartElement) return;

  const items = getItems();
  const cartItemsContainer = cartElement.querySelector('.lecart-items');
  if (!cartItemsContainer) return;

  const focus = currentItemFocus();

  // Vider le conteneur
  cartItemsContainer.textContent = '';

  // Gérer le footer (cacher si vide, afficher si items)
  const footerElement = cartElement.querySelector('.lecart-footer') as HTMLElement;

  if (items.length === 0) {
    cartItemsContainer.appendChild(el('div', 'lecart-empty', t('cart.empty')));
    // hidden (et non display: none) : le bouton de paiement sort aussi de la tabulation du dialogue
    if (footerElement) {
      footerElement.hidden = true;
    }
    // Mettre à jour les bulles de quantité (pour les supprimer)
    updateCartBadges();
    if (focus && panelElement) panelElement.focus();
    return;
  }

  // Afficher le footer et mettre à jour le sous-total
  if (footerElement) {
    footerElement.hidden = false;
  }

  // Section livraison (seulement si l'option deliveryMethods est renseignée)
  renderDeliverySection();

  const subtotalElement = cartElement.querySelector('.lecart-subtotal-value');
  if (subtotalElement) {
    subtotalElement.textContent = formatCurrency(getCartTotal(), config.currency || 'EUR');
  }

  // Ajouter chaque article au panier (construit sans HTML : nom, variante et image ne sont jamais interprétés)
  items.forEach(item => {
    cartItemsContainer.appendChild(buildItem(item));
  });

  restoreItemFocus(focus, cartItemsContainer);

  // Mettre à jour les bulles de quantité
  updateCartBadges();
}

function buildItem(item: CartItem): HTMLElement {
  const itemElement = el('div', 'lecart-item');
  itemElement.dataset.itemId = item.stripePriceId;

  const imageBox = el('div', 'lecart-item-image');
  const imageUrl = safeImageUrl(item.image);
  if (imageUrl) {
    const img = el('img');
    img.src = imageUrl;
    img.alt = ''; // le nom est lu juste à côté
    imageBox.appendChild(img);
  }
  itemElement.appendChild(imageBox);

  const details = el('div', 'lecart-item-details');
  details.appendChild(el('div', 'lecart-item-name', item.name));
  if (item.variant) {
    details.appendChild(el('div', 'lecart-item-variant', item.variant));
  }
  details.appendChild(el('div', 'lecart-item-price', formatCurrency(item.price, config.currency || 'EUR')));

  const quantity = el('div', 'lecart-item-quantity');

  const decrementBtn = el('button', 'lecart-quantity-dec', '-');
  decrementBtn.type = 'button';
  decrementBtn.setAttribute('data-action', 'dec');
  decrementBtn.setAttribute('aria-label', t('cart.decrease', { name: item.name }));

  const quantityInput = el('input', 'lecart-quantity-input');
  quantityInput.type = 'number';
  quantityInput.min = '1';
  quantityInput.max = String(MAX_QUANTITY);
  quantityInput.value = String(item.quantity);
  quantityInput.setAttribute('data-action', 'quantity');
  quantityInput.setAttribute('aria-label', t('cart.quantity', { name: item.name }));

  const incrementBtn = el('button', 'lecart-quantity-inc', '+');
  incrementBtn.type = 'button';
  incrementBtn.setAttribute('data-action', 'inc');
  incrementBtn.setAttribute('aria-label', t('cart.increase', { name: item.name }));

  quantity.appendChild(decrementBtn);
  quantity.appendChild(quantityInput);
  quantity.appendChild(incrementBtn);
  details.appendChild(quantity);
  itemElement.appendChild(details);

  const removeBtn = el('button', 'lecart-item-remove', '×');
  removeBtn.type = 'button';
  removeBtn.setAttribute('data-action', 'remove');
  removeBtn.setAttribute('aria-label', t('cart.remove', { name: item.name }));
  itemElement.appendChild(removeBtn);

  // Gestion des événements quantité et suppression
  quantityInput.addEventListener('change', () => {
    const newQuantity = parseInt(quantityInput.value, 10) || 1;
    updateItemQuantity(item.stripePriceId, Math.min(MAX_QUANTITY, Math.max(1, newQuantity)));
    updateCartDisplay();
  });

  decrementBtn.addEventListener('click', () => {
    updateItemQuantity(item.stripePriceId, Math.max(1, item.quantity - 1));
    updateCartDisplay();
  });

  incrementBtn.addEventListener('click', () => {
    updateItemQuantity(item.stripePriceId, Math.min(MAX_QUANTITY, item.quantity + 1));
    updateCartDisplay();
  });

  removeBtn.addEventListener('click', () => {
    removeItem(item.stripePriceId);
    updateCartDisplay();
  });

  return itemElement;
}

function createCartElements(): void {
  // Création des éléments du panier
  cartElement = el('div', `lecart-container lecart-theme-${config.theme} lecart-position-${config.position}`);

  const backdrop = el('div', 'lecart-backdrop');

  const panel = el('div', 'lecart-panel');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-labelledby', 'lecart-title');
  panel.tabIndex = -1;
  panelElement = panel;

  const header = el('div', 'lecart-header');
  const title = el('h2', undefined, t('cart.title'));
  title.id = 'lecart-title';
  const closeBtn = el('button', 'lecart-close', '×');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', t('cart.close'));
  header.appendChild(title);
  header.appendChild(closeBtn);

  const itemsContainer = el('div', 'lecart-items');

  const footer = el('div', 'lecart-footer');
  const subtotal = el('div', 'lecart-subtotal');
  subtotal.appendChild(el('span', 'lecart-subtotal-label', t('cart.subtotal')));
  const subtotalValue = el('span', 'lecart-subtotal-value', '0');
  subtotalValue.setAttribute('aria-live', 'polite');
  subtotal.appendChild(subtotalValue);
  const checkoutBtn = el('button', 'lecart-checkout-btn', t('cart.checkout'));
  checkoutBtn.type = 'button';
  footer.appendChild(subtotal);
  footer.appendChild(checkoutBtn);

  panel.appendChild(header);
  panel.appendChild(itemsContainer);
  panel.appendChild(footer);
  cartElement.appendChild(backdrop);
  cartElement.appendChild(panel);

  // Ajouter au DOM
  document.body.appendChild(cartElement);

  // Setup des événements
  closeBtn.addEventListener('click', closeCart);
  backdrop.addEventListener('click', closeCart);
  checkoutBtn.addEventListener('click', initiateCheckout);
}

// Textes de l'interface après un changement de langue
export function refreshUI(): void {
  if (!cartElement) return;
  const title = cartElement.querySelector('.lecart-header h2');
  if (title) title.textContent = t('cart.title');
  const closeBtn = cartElement.querySelector('.lecart-close');
  if (closeBtn) closeBtn.setAttribute('aria-label', t('cart.close'));
  const subtotalLabel = cartElement.querySelector('.lecart-subtotal-label');
  if (subtotalLabel) subtotalLabel.textContent = t('cart.subtotal');
  const checkoutBtn = cartElement.querySelector('.lecart-checkout-btn');
  if (checkoutBtn) checkoutBtn.textContent = t('cart.checkout');
  refreshDeliveryTexts();
  updateCartDisplay();
}

function initiateCheckout(): void {
  const items = getItems();
  if (items.length === 0) return;

  // Mode de livraison incomplet (point relais non choisi) : on reste dans le panier
  if (!isDeliveryReady()) {
    handleDeliveryNotReady();
    return;
  }

  createCheckoutSession({
    items: items.map(item => ({
      stripePriceId: item.stripePriceId,
      quantity: item.quantity
    }))
  });
}

/**
 * Met à jour les bulles de quantité sur tous les boutons d'ouverture du panier
 */
export function updateCartBadges(): void {
  // Si la fonctionnalité est désactivée, on ne fait rien
  if (!config || !config.showCartBadge) return;

  const cartCount = getCartCount();
  const cartOpenButtons = document.querySelectorAll('[data-lecart-open]');

  cartOpenButtons.forEach((button) => {
    // Chercher une bulle existante
    let badge = button.querySelector('.lecart-badge') as HTMLElement;

    // Si le panier est vide, supprimer la bulle
    if (cartCount === 0) {
      if (badge) {
        badge.remove();
      }
      return;
    }

    // Si la bulle n'existe pas, la créer
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'lecart-badge';
      button.appendChild(badge);
    }

    // Mettre à jour le contenu de la bulle
    badge.textContent = cartCount.toString();
  });
}
