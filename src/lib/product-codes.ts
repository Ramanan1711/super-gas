export interface DeliveryPricingConfig {
  cylinder19kgCommercial: number;
  cylinder47kgIndustrial: number;
  cylinder25kgCommercial?: number;
  cylinder14kgDomestic: number;
  cylinder5kgMiniCommercial: number;
  commercialGstPercent: number;
  domesticGstPercent: number;
}

export const DEFAULT_DELIVERY_PRICING: DeliveryPricingConfig = {
  cylinder19kgCommercial: 1850.0,
  cylinder47kgIndustrial: 4200.0,
  cylinder25kgCommercial: 2450.0,
  cylinder14kgDomestic: 850.0,
  cylinder5kgMiniCommercial: 620.0,
  commercialGstPercent: 18,
  domesticGstPercent: 5,
};

const CODE_ALIAS_GROUPS: string[][] = [
  ['19KG_COMM', 'COMM_19KG', '19.5KG_COMM'],
  ['47.5KG_IND', '47KG_IND', 'IND_47KG'],
  ['14.2KG_DOM', '14KG_DOM', 'DOM_14KG'],
  ['5KG_DOM', '5KG_COMM', 'DOM_5KG', 'COMM_5KG'],
  ['25KG_COMM', 'COMM_25KG'],
];

/**
 * Returns all equivalent product code aliases for DB lookups (canonical seeded codes + legacy aliases).
 */
export function getProductCodeAliases(code: string): string[] {
  const upper = code.trim().toUpperCase();
  const group = CODE_ALIAS_GROUPS.find((g) => g.includes(upper));
  return group ? group : [code.trim()];
}

/**
 * Maps a human-readable cylinder label/type to the canonical seeded CylinderProduct.code.
 */
export function getCanonicalProductCode(cylinderType: string): string {
  const lower = cylinderType.toLowerCase();
  if (lower.includes('47')) return '47.5KG_IND';
  if (lower.includes('25')) return '25KG_COMM';
  if (lower.includes('19')) return '19KG_COMM';
  if (lower.includes('5kg') || lower.includes('5 kg') || lower.startsWith('5')) return '5KG_DOM';
  return '14.2KG_DOM';
}

/**
 * Returns the pre-tax unit price for a cylinder category from live agency pricing settings.
 */
export function getCategoryUnitPrice(
  cylinderType: string,
  pricing: DeliveryPricingConfig = DEFAULT_DELIVERY_PRICING
): number {
  const lower = cylinderType.toLowerCase();
  if (lower.includes('47')) return pricing.cylinder47kgIndustrial;
  if (lower.includes('25')) return pricing.cylinder25kgCommercial ?? 2450.0;
  if (lower.includes('19')) return pricing.cylinder19kgCommercial;
  if (lower.includes('5kg') || lower.includes('5 kg') || lower.startsWith('5') || lower.includes('mini')) {
    return pricing.cylinder5kgMiniCommercial;
  }
  return pricing.cylinder14kgDomestic;
}

/**
 * Returns the GST percentage for a customer type from live agency pricing settings.
 */
export function getCustomerGstPercent(
  customerType: string | null | undefined,
  pricing: DeliveryPricingConfig = DEFAULT_DELIVERY_PRICING
): number {
  return customerType?.toUpperCase() === 'DOMESTIC'
    ? pricing.domesticGstPercent
    : pricing.commercialGstPercent;
}
