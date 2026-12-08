import { saveCart, loadCart } from '../storage/local-storage';

export interface CartItem {
  stripePriceId: string;
  name: string;
  price: number;
  quantity: number;
  image?: string;
  variant?: string;
}

// Limite de l'API de checkout (lecart-cloud refuse une quantité supérieure à 100)
export const MAX_QUANTITY = 100;

let items: CartItem[] = [];

function clampQuantity(quantity: number): number {
  return Math.min(MAX_QUANTITY, Math.max(0, Math.floor(quantity)));
}

// Écarte les entrées abîmées ou d'un ancien format trouvées dans le stockage
function isValidItem(item: any): item is CartItem {
  return !!item
    && typeof item.stripePriceId === 'string' && item.stripePriceId !== ''
    && typeof item.name === 'string'
    && typeof item.price === 'number' && Number.isFinite(item.price)
    && typeof item.quantity === 'number' && item.quantity >= 1
    && (item.image === undefined || typeof item.image === 'string')
    && (item.variant === undefined || typeof item.variant === 'string');
}

// Initialisation du panier depuis le stockage
export function initCart(): void {
  const stored = loadCart() || [];
  items = Array.isArray(stored)
    ? stored.filter(isValidItem).map(item => ({ ...item, quantity: clampQuantity(item.quantity) }))
    : [];
}

// Ajout d'un article
export function addItem(item: Omit<CartItem, 'quantity'>, quantity = 1): void {
  const existingItemIndex = items.findIndex(i => i.stripePriceId === item.stripePriceId);

  if (existingItemIndex >= 0) {
    // Mise à jour de la quantité si l'article existe déjà
    items[existingItemIndex].quantity = clampQuantity(items[existingItemIndex].quantity + quantity);
  } else {
    // Ajout d'un nouvel article (une quantité nulle ou négative n'ajoute rien)
    const initial = clampQuantity(quantity);
    if (initial < 1) return;
    items.push({ ...item, quantity: initial });
  }

  saveCart(items);
}

// Suppression d'un article
export function removeItem(stripePriceId: string): void {
  items = items.filter(item => item.stripePriceId !== stripePriceId);
  saveCart(items);
}

// Mise à jour de la quantité
export function updateItemQuantity(stripePriceId: string, quantity: number): void {
  const itemIndex = items.findIndex(item => item.stripePriceId === stripePriceId);

  if (itemIndex >= 0) {
    if (quantity <= 0) {
      items.splice(itemIndex, 1);
    } else {
      items[itemIndex].quantity = clampQuantity(quantity) || 1;
    }
    saveCart(items);
  }
}

// Vider le panier
export function clearCart(): void {
  items = [];
  saveCart(items);
}

// Obtenir tous les articles
export function getItems(): CartItem[] {
  return [...items]; // Retourne une copie pour éviter les mutations directes
}

// Calculer le total
export function getCartTotal(): number {
  return items.reduce((total, item) => total + (item.price * item.quantity), 0);
}

// Calculer le nombre d'articles
export function getCartCount(): number {
  return items.reduce((count, item) => count + item.quantity, 0);
}
