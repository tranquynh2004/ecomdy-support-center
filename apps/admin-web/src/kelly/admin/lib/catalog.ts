import type { Product } from '@/kelly/shared/types';

export type Category = 'payment' | 'balance' | 'accounts' | 'ads' | 'other';

/** "White Label" is an internal word: never show it as a product. */
const HIDDEN_PRODUCT_NAMES = ['White Label'];

export const isShownProduct = (product: Product) => !HIDDEN_PRODUCT_NAMES.includes(product.name);
