import { Hex } from "viem";
import { NextFunction, Response } from "express";
import { getCollaboratorProxy } from "../../domain/contract";
import { logger } from "../../infra/logger";
import { throwError } from "../../infra/errorHandler";
import { CustomRequest } from "../../types";
import { throwIfAuthUnavailable } from "./throwIfAuthUnavailable";

export const canDelete = async (
  req: CustomRequest,
  res: Response,
  next: NextFunction
) => {
  const invokerAddress = req.invokerAddress;
  const contractAddress = req.contractAddress;
  if (!req.isAuthenticated) {
    throwIfAuthUnavailable(req, res);
    return throwError({
      code: 403,
      message: `${invokerAddress} does not have permission to delete file for portal ${contractAddress}`,
      req,
    });
  }
  // A Collaborator workspace deletes files on chain only.
  let proxy: Hex | null = null;
  if (contractAddress) {
    try {
      proxy = await getCollaboratorProxy(contractAddress as Hex, { fresh: true });
    } catch (err) {
      logger.error(err, "collaborator: proxyOf read failed");
      return throwError({
        code: 503,
        message: "Could not verify the Portal, try again shortly",
        req,
      });
    }
  }
  if (proxy) {
    return throwError({
      code: 403,
      message: `Portal ${contractAddress} deletes files on chain only`,
      req,
    });
  }
  next();
};
