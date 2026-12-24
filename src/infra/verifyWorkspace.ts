import { getCollaboratorProxy } from "../domain/contract";
import { v4 as uuidv4 } from "uuid";
import { Hex, isAddress } from "viem";
import { NextFunction, Response } from "express";
import { ContractMeta, CustomRequest } from "../types";
import { verifyCollaboratorInvoker } from "./collaboratorAuth";
import { logger } from "./logger";

function decodeContractMeta(header: string): ContractMeta[] | null {
  try {
    const parsed = JSON.parse(Buffer.from(header, "base64").toString("utf-8"));
    return Array.isArray(parsed) ? (parsed as ContractMeta[]) : null;
  } catch {
    return null;
  }
}

// Contract-mode Portals only: the caller's own member or agent DID, or the Portal owner's DID.
export async function verifyWorkspace(
  req: CustomRequest,
  _res: Response,
  next: NextFunction
) {
  const metaHeader = req.headers["x-contract-meta"] as string | undefined;
  const meta = metaHeader ? decodeContractMeta(metaHeader) : null;
  const invokerAddress = (
    metaHeader ? req.headers["x-invoker-address"] : req.headers["invoker"]
  ) as string;
  const contractHeader = req.headers["contract"] as string | undefined;
  const contractAddresses: string[] = meta
    ? meta.map((m) => m.contractAddress)
    : contractHeader
      ? contractHeader.split(",")
      : [];

  req.requestId = uuidv4();
  req.isAuthenticated = false;
  req.invokerAddress = invokerAddress;
  req.chainId = req.headers["chain"] as string;
  req.contractAddresses = contractAddresses;
  req.contractAddress = contractAddresses[0];
  if (meta) req.contractMeta = meta;

  let token = req.headers["authorization"] as string;
  if (!token || !invokerAddress || contractAddresses.length !== 1) return next();
  token = token.startsWith("Bearer ") ? token.slice(7) : token;

  const contractAddress = contractAddresses[0] as Hex;
  // A malformed or mis-checksummed address is a refusal, not a failed read.
  if (
    typeof contractAddress !== "string" ||
    typeof invokerAddress !== "string" ||
    !isAddress(contractAddress) ||
    !isAddress(invokerAddress)
  ) {
    return next();
  }
  try {
    const proxy = await getCollaboratorProxy(contractAddress, { fresh: true });
    if (proxy) {
      const result = await verifyCollaboratorInvoker(
        token,
        { contractAddress, proxy },
        invokerAddress as Hex
      );
      req.isAuthenticated = result.ok;
    }
  } catch (err) {
    logger.error(err, "workspace route: chain read failed");
    req.authUnavailable = true;
  }
  next();
}
