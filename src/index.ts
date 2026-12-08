import { init, getConfig } from './core';
import { openCart, closeCart, refreshUI, updateCartDisplay } from './ui/cart-ui';
import { clearCart as clearCartItems } from './core/cart';
import { setLanguage as setTranslationLanguage, getCurrentLanguage } from './i18n';
import { checkPaymentSuccess as checkPayment } from './api/stripe';
import { VERSION } from './version';

export type { LeCartConfig } from './core/config';
export type {
  DeliveryMethod,
  PickupPoint,
  PickupPointProvider,
  PickupPointProviderContext,
  PickupPointConfig,
  MondialRelayPickupConfig,
  CustomPickupConfig,
  PickupFallback,
  ResourceSource
} from './delivery/types';

// Vider le panier met aussi à jour la liste et les bulles de quantité
function clearCart(): void {
  clearCartItems();
  updateCartDisplay();
}

// Retour de Stripe : le panier vidé doit aussi disparaître de l'écran
function checkPaymentSuccess(): void {
  checkPayment();
  updateCartDisplay();
}

// Changement de langue : les textes déjà affichés sont redessinés
function setLanguage(lang: string): void {
  setTranslationLanguage(lang);
  refreshUI();
}

// API publique exposée
const LeCart = {
  version: VERSION,
  init,
  openCart,
  closeCart,
  clearCart,
  setLanguage,
  getLanguage: getCurrentLanguage,
  checkPaymentSuccess,
  getConfig
};

// Auto-initialisation si data-lecart-autoinit est présent
function autoInit(): void {
  const autoInitEl = document.querySelector('[data-lecart-autoinit]');
  if (!autoInitEl) return;
  let config: any;
  try {
    config = JSON.parse(autoInitEl.getAttribute('data-lecart-config') || '{}');
  } catch (error) {
    console.error('LeCart: data-lecart-config is not valid JSON', error);
    return;
  }
  try {
    LeCart.init(config);
  } catch (error) {
    console.error(error);
  }
}

// Rien n'est fait hors navigateur (rendu serveur, import dans Node)
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', autoInit);
  } else {
    autoInit();
  }

  // Exposition globale
  (window as any).LeCart = LeCart;
}

export default LeCart;
