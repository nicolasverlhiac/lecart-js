import { setupEventListeners } from './events';
import { initStorage } from '../storage/local-storage';
import { initUI } from '../ui/cart-ui';
import { initTranslations } from '../i18n';
import { initCart } from './cart';
import { initDelivery } from '../delivery';
import { cdnDistUrl } from '../version';
import { LeCartConfig, DEFAULT_SHIPPING_COUNTRIES, getConfig, isInitialized, setConfig } from './config';

export type { LeCartConfig } from './config';
export { getConfig };

const DEFAULT_CONFIG: Partial<LeCartConfig> = {
  currency: 'EUR',
  theme: 'light',
  language: 'en',
  detectBrowserLanguage: true,
  fallbackLanguage: 'en',
  position: 'right',
  cartLifetime: 24, // 24 heures par défaut
  cssPath: `${cdnDistUrl()}/lecart.css`,
  showCartBadge: true, // Bulle de quantité activée par défaut
  openCartOnAdd: true, // Ouvrir le panier automatiquement après ajout
  showAddedFeedback: true,
  collectShippingAddress: false, // Désactivé par défaut
  shippingCountries: DEFAULT_SHIPPING_COUNTRIES, // Principaux pays
  collectPhoneNumber: false // Désactivé par défaut
};

export function init(userConfig: Partial<LeCartConfig>): void {
  if (isInitialized()) {
    console.warn('LeCart already initialized');
    return;
  }

  // Fusion des configurations
  const config = { ...DEFAULT_CONFIG, ...userConfig } as LeCartConfig;

  // Vérification des configurations requises
  if (!config.lecartApiKey) {
    throw new Error('LeCart: lecartApiKey is required');
  }

  if (!config.checkoutEndpoint) {
    throw new Error('LeCart: checkoutEndpoint is required');
  }

  if (config.deliveryMethods && config.deliveryMethods.length > 0 && config.shippingOptions && config.shippingOptions.length > 0) {
    console.warn('LeCart: deliveryMethods is set, shippingOptions will be ignored');
  }

  // Initialisation des modules
  initDelivery(config);
  initTranslations(config);
  initStorage(config);
  initCart();
  initUI(config);
  setupEventListeners();

  setConfig(config);
  console.log('LeCart initialized successfully');
}
