import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_DELIVERY_PRICING,
  getCanonicalProductCode,
  getCategoryUnitPrice,
  getCustomerGstPercent,
  getProductCodeAliases,
} from '@/lib/product-codes';

describe('Product Code & Pricing Helpers', () => {
  it('maps cylinder labels to canonical seeded product codes and resolves legacy aliases', () => {
    assert.equal(getCanonicalProductCode('19 kg Commercial'), '19KG_COMM');
    assert.equal(getCanonicalProductCode('47.5 kg Industrial'), '47.5KG_IND');
    assert.equal(getCanonicalProductCode('14.2 kg Domestic'), '14.2KG_DOM');
    assert.equal(getCanonicalProductCode('5 kg Domestic'), '5KG_DOM');

    assert.ok(getProductCodeAliases('COMM_19KG').includes('19KG_COMM'));
    assert.ok(getProductCodeAliases('IND_47KG').includes('47.5KG_IND'));
    assert.ok(getProductCodeAliases('DOM_14KG').includes('14.2KG_DOM'));
    assert.ok(getProductCodeAliases('DOM_5KG').includes('5KG_DOM'));
  });

  it('computes pre-tax category unit prices and customer GST rates from pricing config', () => {
    assert.equal(getCategoryUnitPrice('5 kg Domestic', DEFAULT_DELIVERY_PRICING), 620);
    assert.equal(getCategoryUnitPrice('14.2 kg Domestic', DEFAULT_DELIVERY_PRICING), 850);
    assert.equal(getCategoryUnitPrice('19 kg Commercial', DEFAULT_DELIVERY_PRICING), 1850);
    assert.equal(getCategoryUnitPrice('47.5 kg Industrial', DEFAULT_DELIVERY_PRICING), 4200);

    const customPricing = {
      ...DEFAULT_DELIVERY_PRICING,
      cylinder19kgCommercial: 1990,
      commercialGstPercent: 18,
      domesticGstPercent: 5,
    };
    assert.equal(getCategoryUnitPrice('19 kg Commercial', customPricing), 1990);
    assert.equal(getCustomerGstPercent('COMMERCIAL', customPricing), 18);
    assert.equal(getCustomerGstPercent('DOMESTIC', customPricing), 5);
  });
});
