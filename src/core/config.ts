/**
 * Configuration de LeCart, dans un module à part pour éviter les dépendances circulaires
 * entre l'initialisation, les événements et le checkout.
 */
import type { DeliveryMethod } from '../delivery/types';

export interface LeCartConfig {
  lecartApiKey: string;
  checkoutEndpoint: string;
  currency?: string;
  theme?: 'light' | 'dark' | 'custom';
  language?: string;
  translations?: Record<string, any>;
  detectBrowserLanguage?: boolean; // Langue du navigateur si elle est disponible, sinon `language`
  fallbackLanguage?: string; // Langue utilisée si `language` n'est pas disponible
  position?: 'right' | 'left';
  cartLifetime?: number; // en heures
  cssPath?: string; // Feuille de style chargée par LeCart (défaut : celle de la version chargée, sur unpkg)
  showCartBadge?: boolean; // Afficher la bulle de quantité sur les boutons d'ouverture du panier
  openCartOnAdd?: boolean; // Ouvrir automatiquement le panier après l'ajout d'un produit
  showAddedFeedback?: boolean; // Afficher « ✓ Ajouté » une seconde sur le bouton d'ajout
  collectShippingAddress?: boolean; // Collecter l'adresse de livraison lors du checkout
  shippingCountries?: string[]; // Pays autorisés pour la livraison (ISO 3166-1 alpha-2)
  collectPhoneNumber?: boolean; // Collecter le numéro de téléphone lors du checkout
  shippingOptions?: string[]; // IDs des Stripe Shipping Rates (ex: ['shr_xxxxx', 'shr_yyyyy'])
  deliveryMethods?: DeliveryMethod[]; // Modes de livraison choisis dans le panier (prime sur shippingOptions)
}

export const DEFAULT_SHIPPING_COUNTRIES = ['US', 'CA', 'GB', 'FR', 'DE', 'ES', 'IT', 'NL', 'BE', 'CH', 'AT', 'IE', 'PT', 'DK', 'SE', 'NO', 'FI', 'PL', 'CZ', 'AU', 'NZ', 'JP', 'SG', 'HK'];

let config: LeCartConfig | null = null;

export function setConfig(value: LeCartConfig): void {
  config = value;
}

export function isInitialized(): boolean {
  return config !== null;
}

export function getConfig(): LeCartConfig {
  if (!config) {
    throw new Error('LeCart not initialized');
  }
  return config;
}
