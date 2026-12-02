import { PRO_ENTITLEMENT_ID, STORE_PRODUCT_IDS, type BillingPeriod } from '@stoodley/core';

/**
 * Store purchases. RevenueCat is NOT installed yet. The paywall shows plans from the @stoodley/core billing
 * constants and calls purchasePro(); wire the SDK here and nowhere else.
 *
 * TODO(revenuecat): install react-native-purchases (needs a development build), configure it with the
 * RevenueCat public key, fetch the "default" offering for real prices, and replace the bodies below.
 */

export interface PlanOffer {
  period: BillingPeriod;
  productId: string;
  /** Localised price from the store, e.g. "$59.99". null until RevenueCat supplies it. */
  priceString: string | null;
}

export const PLAN_OFFERS: readonly PlanOffer[] = [
  { period: 'yearly', productId: STORE_PRODUCT_IDS.yearly, priceString: null },
  { period: 'monthly', productId: STORE_PRODUCT_IDS.monthly, priceString: null },
];

export type PurchaseResult = { status: 'purchased' } | { status: 'cancelled' } | { status: 'unavailable' };

/** TODO(revenuecat): Purchases.purchasePackage(...) and check customerInfo.entitlements.active[PRO_ENTITLEMENT_ID]. */
export async function purchasePro(period: BillingPeriod): Promise<PurchaseResult> {
  void period;
  void PRO_ENTITLEMENT_ID;
  return { status: 'unavailable' };
}

/** TODO(revenuecat): Purchases.restorePurchases(). */
export async function restorePurchases(): Promise<PurchaseResult> {
  return { status: 'unavailable' };
}
