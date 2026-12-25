import type { Response } from "express";
import type { ErrorCode, Result } from "../services/types.js";

const STATUS: Partial<Record<ErrorCode, number>> = {
  INVALID_INPUT: 400,
  USER_NOT_FOUND: 401,
  RESTAURANT_NOT_FOUND: 404, DISH_NOT_FOUND: 404, ITEM_NOT_IN_CART: 404, ORDER_NOT_FOUND: 404, CONFIRMATION_NOT_FOUND: 404,
  CONFIRMATION_WRONG_USER: 403,
  CART_EMPTY: 422,
  GROUP_NOT_FOUND: 404,
  NOT_GROUP_HOST: 403,
};

/** Maps a service Result to HTTP. Guardrail/state violations default to 409 with a stable error code. */
export function sendResult<T>(res: Response, r: Result<T>, okStatus = 200) {
  if (r.ok) return void res.status(okStatus).json(r.data);
  res.status(STATUS[r.error.code] ?? 409).json({ error: r.error });
}