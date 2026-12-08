/**
 * Types de la livraison : modes proposés dans le panier et points relais.
 */

// Point relais choisi par le client, indépendant du transporteur
export interface PickupPoint {
  id: string;
  name: string;
  address1: string;
  address2?: string;
  postalCode: string;
  city: string;
  country: string; // ISO 3166-1 alpha-2
  carrier: string; // ex : 'Mondial Relay'
}

// Contexte transmis à un sélecteur de points relais au moment de l'afficher
export interface PickupPointProviderContext {
  countries: string[];
  country: string;
  postalCode?: string;
  language: string;
  // null quand le client désélectionne le point
  onSelect(point: PickupPoint | null): void;
}

// Sélecteur de points relais branchable (widget d'un transporteur, API maison...)
export interface PickupPointProvider {
  carrier: string;
  mount(container: HTMLElement, context: PickupPointProviderContext): void | Promise<void>;
  // Appelé chaque fois que le sélecteur redevient visible (recalcul d'une carte, par exemple)
  onVisible?(container: HTMLElement): void;
}

// Que faire si le sélecteur ne se charge pas :
// 'none' (défaut) bloque le paiement, 'contact' laisse payer avec un point « à choisir avec le vendeur »
export type PickupFallback = 'none' | 'contact';

// URL d'un script ou d'une feuille de style, avec son empreinte SRI facultative
export type ResourceSource = string | { src: string; integrity?: string };

interface PickupConfigBase {
  countries?: string[]; // Pays proposés dans la recherche (défaut : ['FR'])
  fallback?: PickupFallback;
  loadTimeout?: number; // Délai maximal de chargement du sélecteur, en millisecondes (défaut : 20000)
}

export interface MondialRelayPickupConfig extends PickupConfigBase {
  provider: 'mondial-relay';
  brand: string; // Code client (enseigne) Mondial Relay, 'BDTEST' pour les essais
  deliveryMode?: string; // ColLivMod : '24R' (relais L, défaut), '24L' (XL)...
  resultsCount?: number; // Nombre de points renvoyés (défaut du widget : 7)
  // URLs des scripts, pour les héberger soi-même si besoin
  scripts?: {
    jquery?: ResourceSource;
    leafletJs?: ResourceSource;
    leafletCss?: ResourceSource;
    widget?: ResourceSource;
  };
}

export interface CustomPickupConfig extends PickupConfigBase {
  provider: PickupPointProvider;
}

export type PickupPointConfig = MondialRelayPickupConfig | CustomPickupConfig;

export interface DeliveryMethod {
  id: string; // Identifiant interne, recopié dans les metadata Stripe
  label: string; // Libellé affiché dans le panier
  shippingRate: string; // ID du tarif Stripe (shr_...) envoyé à Checkout pour ce mode
  description?: string; // ex : '3 à 5 jours ouvrés'
  price?: number; // Prix affiché dans le panier (le montant facturé reste celui du tarif Stripe)
  pickupPoint?: PickupPointConfig; // Présent : le client doit choisir un point relais
}
