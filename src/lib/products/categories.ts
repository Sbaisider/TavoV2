/**
 * Categorie prodotto — enum fissa MVP (decisione Omar, 2026-05-17).
 *
 * In futuro si può convertire in tabella `product_categories` per tenant se servono
 * categorie personalizzate. Per ora fissa per evitare typo, garantire UI consistente
 * (select dropdown) e analytics aggregate affidabili.
 */
export const PRODUCT_CATEGORIES = [
  "bottiglie",
  "shot",
  "birre",
  "cocktail",
  "analcolici",
  "ingressi",
  "extra",
] as const;

export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

export function isProductCategory(value: unknown): value is ProductCategory {
  return typeof value === "string" && (PRODUCT_CATEGORIES as readonly string[]).includes(value);
}

/** Label leggibile per UI (mantiene minuscolo come lo schema, ma con prima maiuscola). */
export const PRODUCT_CATEGORY_LABELS: Record<ProductCategory, string> = {
  bottiglie: "Bottiglie",
  shot: "Shot",
  birre: "Birre",
  cocktail: "Cocktail",
  analcolici: "Analcolici",
  ingressi: "Ingressi",
  extra: "Extra",
};
