export type ErrorCode =
  | "INVALID_INPUT" | "USER_NOT_FOUND" | "RESTAURANT_NOT_FOUND" | "DISH_NOT_FOUND"
  | "RESTAURANT_CLOSED" | "DIET_VIOLATION" | "ALLERGEN_CONFLICT"
  | "MULTI_RESTAURANT_CART" | "QUANTITY_LIMIT" | "ITEM_NOT_IN_CART" | "CART_EMPTY" | "ADDRESS_MISSING"
  | "CONFIRMATION_NOT_FOUND" | "CONFIRMATION_EXPIRED" | "CONFIRMATION_ALREADY_USED"
  | "CONFIRMATION_WRONG_USER" | "CART_CHANGED" | "HIGH_VALUE_CONFIRMATION_REQUIRED"
  | "ORDER_NOT_FOUND" | "ORDER_NOT_CANCELLABLE" | "ORDER_ALREADY_CANCELLED"
  | "GROUP_NOT_FOUND" | "GROUP_NOT_OPEN" | "NOT_GROUP_HOST";

export interface ServiceError {
  code: ErrorCode;
  message: string;
  details?: Record<string, unknown>;
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: ServiceError };

export const ok = <T>(data: T): Result<T> => ({ ok: true, data });
export const fail = (code: ErrorCode, message: string, details?: Record<string, unknown>) =>
  ({ ok: false, error: { code, message, ...(details ? { details } : {}) } }) as const;

export const HIGH_VALUE_THRESHOLD_INR = 2000;
export const CONFIRMATION_TTL_MINUTES = 5;
export const MAX_QTY_PER_DISH = 20;