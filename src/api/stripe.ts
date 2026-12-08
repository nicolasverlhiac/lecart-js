import { getConfig, DEFAULT_SHIPPING_COUNTRIES } from '../core/config';
import { clearCart } from '../core/cart';
import { t } from '../i18n';
import { isDeliveryEnabled, isDeliveryReady, getDeliveryCheckoutData, clearPickupPoints } from '../delivery';
import { el } from '../utils/dom';

interface CheckoutItem {
  stripePriceId: string;
  quantity: number;
}

interface CheckoutData {
  items: CheckoutItem[];
}

// Paiement en cours : l'identifiant envoyé dans success_url, à retrouver au retour de Stripe
const PENDING_CHECKOUT_KEY = 'lecart-checkout';
const PENDING_CHECKOUT_LIFETIME = 24 * 60 * 60 * 1000;

export async function createCheckoutSession(data: CheckoutData): Promise<void> {
  const config = getConfig();
  const { lecartApiKey, checkoutEndpoint } = config;

  // Une session est déjà en cours de création (double clic, touche Entrée répétée)
  if (document.querySelector('.lecart-loading-overlay')) return;

  // Point relais exigé mais non choisi : pas de session Stripe
  if (isDeliveryEnabled() && !isDeliveryReady()) {
    showError(t('delivery.pickupPointRequired'));
    return;
  }

  try {
    // Afficher l'overlay de chargement
    showLoadingOverlay();

    // Préparer l'URL de retour avec un identifiant, comparé au retour pour vider le panier
    const cartId = generateCartId();
    rememberPendingCheckout(cartId);
    const successUrl = new URL(window.location.href);
    successUrl.searchParams.set('payment_success', 'true');
    successUrl.searchParams.set('cart_id', cartId);

    // Préparer le body de la requête
    const requestBody: any = {
      items: data.items,
      success_url: successUrl.toString(),
      cancel_url: window.location.href,
      metadata: { cart_id: cartId }
    };

    // Ajouter la collecte d'adresse si activée
    if (config.collectShippingAddress) {
      requestBody.shipping_address_collection = {
        allowed_countries: config.shippingCountries || DEFAULT_SHIPPING_COUNTRIES
      };
    }

    // Ajouter la collecte de téléphone si activée
    if (config.collectPhoneNumber) {
      requestBody.phone_number_collection = {
        enabled: true
      };
    }

    // Ajouter les options de livraison si spécifiées
    if (config.shippingOptions && config.shippingOptions.length > 0) {
      requestBody.shipping_options = config.shippingOptions.map(rateId => ({
        shipping_rate: rateId
      }));
    }

    // Mode de livraison choisi dans le panier : seul son tarif est proposé,
    // et le point relais part dans les metadata de la session
    const delivery = getDeliveryCheckoutData();
    if (delivery) {
      requestBody.shipping_options = [{ shipping_rate: delivery.shippingRate }];
      requestBody.metadata = { ...delivery.metadata, cart_id: cartId };
    }

    // Appel à l'API de checkout
    const response = await fetch(checkoutEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': lecartApiKey,
      },
      body: JSON.stringify(requestBody),
    });

    if (!response.ok) {
      const detail = await readErrorMessage(response);
      throw new Error(`Error: ${response.status}${detail ? ` (${detail})` : ''}`);
    }

    const session = await response.json();
    const redirectUrl = toRedirectUrl(session && session.url);
    if (!redirectUrl) {
      throw new Error('The checkout endpoint did not return a valid session URL');
    }

    // Redirection vers Stripe Checkout
    navigation.go(redirectUrl);

  } catch (error) {
    console.error('LeCart: Failed to create checkout session', error);
    hideLoadingOverlay();
    showError(t('checkout.error'));
  }
}

// Redirection isolée dans un objet pour que les tests puissent l'observer (jsdom ne navigue pas)
export const navigation = {
  go(url: string): void {
    window.location.href = url;
  }
};

// Message d'erreur renvoyé par l'API (pour le journal du navigateur, jamais montré au client)
async function readErrorMessage(response: Response): Promise<string> {
  try {
    const body = await response.json();
    return body && typeof body.error === 'string' ? body.error : '';
  } catch {
    return '';
  }
}

function toRedirectUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value === '') return null;
  try {
    const url = new URL(value, window.location.href);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

// Page restaurée depuis le cache de navigation (bouton Retour depuis Stripe) : retirer l'overlay
export function resetAfterPageRestore(): void {
  hideLoadingOverlay();
}

function rememberPendingCheckout(cartId: string): void {
  try {
    localStorage.setItem(PENDING_CHECKOUT_KEY, JSON.stringify({ cartId, expiry: Date.now() + PENDING_CHECKOUT_LIFETIME }));
  } catch (error) {
    console.error('LeCart: Failed to save the pending checkout', error);
  }
}

// Vrai si `cartId` est le paiement lancé depuis ce navigateur. L'enregistrement n'est retiré
// que s'il correspond ou s'il est périmé : un lien forgé ne l'efface pas.
function matchPendingCheckout(cartId: string): boolean {
  try {
    const raw = localStorage.getItem(PENDING_CHECKOUT_KEY);
    if (!raw) return false;
    const pending = JSON.parse(raw);
    if (!pending || typeof pending.cartId !== 'string' || (pending.expiry && pending.expiry < Date.now())) {
      localStorage.removeItem(PENDING_CHECKOUT_KEY);
      return false;
    }
    if (pending.cartId !== cartId) return false;
    localStorage.removeItem(PENDING_CHECKOUT_KEY);
    return true;
  } catch {
    return false;
  }
}

// Vérifier le succès du paiement et vider le panier si nécessaire.
// Le panier n'est vidé que si cart_id correspond au paiement lancé depuis ce navigateur :
// un lien partagé avec ?payment_success=true ne vide plus le panier de personne.
export function checkPaymentSuccess(): void {
  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get('payment_success') !== 'true') return;

  const returnedId = urlParams.get('cart_id');

  // Nettoyer l'URL dans tous les cas
  const url = new URL(window.location.href);
  url.searchParams.delete('payment_success');
  url.searchParams.delete('cart_id');
  window.history.replaceState({}, document.title, url.toString());

  if (!returnedId || !matchPendingCheckout(returnedId)) return;

  clearCart();
  // Le point relais n'est pas gardé pour la commande suivante (il a pu fermer entre-temps)
  clearPickupPoints();

  showSuccessMessage(t('checkout.success'));
}

// Génère un ID unique pour le panier
function generateCartId(): string {
  const c: Crypto | undefined = typeof crypto !== 'undefined' ? crypto : undefined;
  if (c && typeof c.randomUUID === 'function') {
    return 'cart_' + c.randomUUID().replace(/-/g, '');
  }
  if (c && typeof c.getRandomValues === 'function') {
    const bytes = c.getRandomValues(new Uint8Array(16));
    return 'cart_' + Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  }
  return 'cart_' + Math.random().toString(36).substring(2, 15) + Date.now().toString(36);
}

// Fonctions d'affichage UI (loading, success, error)
function showLoadingOverlay(): void {
  const overlay = el('div', 'lecart-loading-overlay');
  overlay.setAttribute('role', 'status');
  overlay.setAttribute('aria-live', 'polite');
  overlay.appendChild(el('div', 'lecart-loading-spinner'));
  overlay.appendChild(el('div', 'lecart-loading-text', t('checkout.processing')));

  // Appliquer des styles spécifiques au thème si nécessaire
  const config = getConfig();
  if (config.theme === 'dark') {
    overlay.classList.add('lecart-theme-dark');
  }

  document.body.appendChild(overlay);
}

function hideLoadingOverlay(): void {
  const overlay = document.querySelector('.lecart-loading-overlay');
  if (overlay && overlay.parentNode) {
    overlay.parentNode.removeChild(overlay);
  }
}

function buildNotification(kind: 'success' | 'error', icon: string, message: string): HTMLElement {
  const notification = el('div', `lecart-notification lecart-notification-${kind}`);
  notification.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  const iconEl = el('div', 'lecart-notification-icon', icon);
  iconEl.setAttribute('aria-hidden', 'true');
  notification.appendChild(iconEl);
  notification.appendChild(el('div', 'lecart-notification-message', message));
  return notification;
}

function animateIn(notification: HTMLElement): void {
  // Animation d'entrée (via setTimeout pour permettre au navigateur de traiter le DOM)
  setTimeout(() => {
    notification.style.opacity = '1';
    notification.style.transform = 'translateY(0)';
  }, 10);
}

function dismiss(notification: HTMLElement): void {
  notification.style.opacity = '0';
  notification.style.transform = 'translateY(20px)';

  // Retirer du DOM après la fin de l'animation
  setTimeout(() => {
    if (notification.parentNode) {
      notification.parentNode.removeChild(notification);
    }
  }, 300);
}

function showSuccessMessage(message: string): void {
  const notification = buildNotification('success', '✓', message);
  document.body.appendChild(notification);
  animateIn(notification);

  // Supprimer après 5 secondes
  setTimeout(() => dismiss(notification), 5000);
}

function showError(message: string): void {
  const notification = buildNotification('error', '✕', message);
  document.body.appendChild(notification);
  animateIn(notification);

  // Ajouter un bouton de fermeture
  const closeButton = el('button', 'lecart-notification-close', '×');
  closeButton.type = 'button';
  closeButton.setAttribute('aria-label', t('notifications.close'));
  closeButton.onclick = () => dismiss(notification);
  notification.appendChild(closeButton);

  // Supprimer après 8 secondes
  setTimeout(() => dismiss(notification), 8000);
}
