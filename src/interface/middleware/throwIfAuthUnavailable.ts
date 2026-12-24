import { Response } from "express";
import { throwError } from "../../infra/errorHandler";
import { CustomRequest } from "../../types";

const RETRY_AFTER_SECONDS = "5";

// A chain read needed to authenticate failed: retryable, never a refusal.
export function throwIfAuthUnavailable(req: CustomRequest, res: Response): void {
  if (!req.authUnavailable) return;
  res.set("Retry-After", RETRY_AFTER_SECONDS);
  throwError({
    code: 503,
    message: "Could not verify access right now, try again shortly",
    req,
  });
}
