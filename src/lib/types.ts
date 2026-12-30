export const CATEGORIES = ['top', 'bottom', 'dress', 'outerwear', 'shoes', 'bag', 'jewellery', 'accessory'] as const;
export type Category = (typeof CATEGORIES)[number];

export const SEASONS = ['summer', 'monsoon', 'winter'] as const;
export type Season = (typeof SEASONS)[number];

export const OCCASIONS = ['casual', 'office', 'dinner', 'party', 'wedding', 'travel', 'sport'] as const;
export type Occasion = (typeof OCCASIONS)[number];

export const CATEGORY_LABEL: Record<Category, string> = {
  top: 'Tops',
  bottom: 'Bottoms',
  dress: 'Dresses',
  outerwear: 'Outerwear',
  shoes: 'Shoes',
  bag: 'Bags',
  jewellery: 'Jewellery',
  accessory: 'Accessories',
};

export interface Item {
  id: string;
  name: string;
  category: Category;
  kind: string;
  /** Dominant colour as #rrggbb. */
  colour: string;
  pattern: string;
  fabric: string;
  seasons: Season[];
  occasions: Occasion[];
  favourite: boolean;
  inLaundry: boolean;
  price?: number;
  /** ISO dates, oldest first. */
  worn: string[];
  createdAt: string;
  deletedAt?: string;
  /** Saved without details, waiting to be named and tagged. */
  unsorted?: boolean;
  /** ISO time of the last change, stamped by the database. */
  updatedAt?: string;
}

export interface Outfit {
  itemIds: string[];
  score: number;
}
