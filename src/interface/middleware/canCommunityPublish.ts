import { throwError } from "../../infra/errorHandler";
import { NextFunction, Response } from "express";
import { CustomRequest } from "../../types";
import { throwIfAuthUnavailable } from "./throwIfAuthUnavailable";

export const canCommunityPublish = async (
  req: CustomRequest,
  res: Response,
  next: NextFunction
) => {
  const invokerAddress = req.invokerAddress;
  const contractAddress = req.contractAddress;
  if (req.isAuthenticated) {
    next();
  } else {
    throwIfAuthUnavailable(req, res);
    let statusCode = 403;
    if (!invokerAddress) {
      statusCode = 401;
    }
    return throwError({
      code: statusCode,
      message: `${invokerAddress} does not have permission to publish to community file for portal ${contractAddress}`,
      req,
    });
  }
};
