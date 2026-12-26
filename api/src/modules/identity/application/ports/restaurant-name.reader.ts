export const RESTAURANT_NAME_READER = Symbol('RestaurantNameReader');

/** Display name of a restaurant (for emails). */
export interface RestaurantNameReader {
  nameOf(restaurantId: string): Promise<string | null>;
}
