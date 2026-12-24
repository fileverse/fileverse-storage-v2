import { Request } from "express";
import type { SmartAccountClient } from "permissionless";
import { createPimlicoClient } from "permissionless/clients/pimlico";
import type {
  Chain,
  RpcSchema,
  Client,
  Transport,
  Hex,
  EncodeDeployDataReturnType,
  Account,
} from "viem";
import {
  SmartAccount,
  WaitForUserOperationReceiptReturnType,
} from "viem/account-abstraction";
import { Document, Types } from "mongoose";

export interface ContractMeta {
  contractAddress: `0x${string}`;
  version: "v1" | "v2";
}

export interface CustomRequest extends Request {
  requestId?: string;
  isAuthenticated?: boolean;
  // A chain read needed to authenticate failed: guards answer 503, never 401 or 403.
  authUnavailable?: boolean;
  invokerAddress?: string | null;
  contractAddress?: string | null;
  chainId?: string | null;
  address?: string;
  contractAddresses?: string[] | null;
  contractMeta?: ContractMeta[] | null;
}

export enum FileIPFSType {
  GATE = "GATE",
  CONTENT = "CONTENT",
  METADATA = "METADATA",
  COMMENT = "COMMENT",
  SUGGESTION = "SUGGESTION",
}

export enum SourceApp {
  DDOC = "ddoc",
  DSHEET = "dsheet",
}

export interface IFile {
  invokerAddress: string;
  contractAddress: string;
  gatewayUrl: string;
  pinataId?: string;
  appFileId: string;
  ipfsHash: string;
  storageType: string;
  networkName: string;
  fileSize: number;
  tags: string[];
  timeStamp: number;
  isDeleted: boolean;
  ipfsType: FileIPFSType;
  isPinned: boolean;
  sourceApp: SourceApp;
  suggestion?: ISuggestionState;
}

export interface ISuggestionState {
  claimed: boolean;
  portal?: string;
  linkId?: string;
  claimedAt?: Date;
}

export interface IUploadedSuggestion {
  cid: string;
  size: number;
}

export type SuggestionClaimResult =
  | { ok: true; size: number }
  | { ok: false; reason: "locked" | "not_found" | "claimed_elsewhere" };

export interface ICreateCommunityFilesParams {
  publishedBy: string;
  thumbnailIPFSHash: string;
  title: string;
  category: string;
  fileLink: string;
  dsheetId: string;
  userHash: string;
  portalAddress: string;
}

export type TSmartAccountClient = SmartAccountClient<
  Transport,
  Chain,
  SmartAccount,
  Client,
  RpcSchema
>;

export interface IExecuteUserOperationRequest {
  contractAddress: Hex;
  data: EncodeDeployDataReturnType;
}

export interface IAgentClient {
  pimlicoClient: ReturnType<typeof createPimlicoClient>;
  initializeAgentClient: () => Promise<void>;
  getAgentAccount: () => Account;
  getAgentAddress: () => Hex;
  getSmartAccountAgent: () => TSmartAccountClient;
  sendUserOperation: (
    request: IExecuteUserOperationRequest | IExecuteUserOperationRequest[],
    customGasLimit?: number
  ) => Promise<Hex>;
  executeUserOperationRequest: (
    request: IExecuteUserOperationRequest | IExecuteUserOperationRequest[],
    timeout: number,
    customGasLimit?: number
  ) => Promise<WaitForUserOperationReceiptReturnType>;
  getNonce: () => bigint;
}

export interface IOnChainFloppy {
  id: bigint;
  shortCode: string;
  groupId: bigint;
  maxCount: bigint;
  diskSpace: bigint;
  grantCount: bigint;
  metadataURI: string;
}

export interface DBFloppy {
  shortCode: string;
  sgid: string;
  name: string;
  description: string;
  img: string;
  metadataURI: string;
  diskSpace: number;
  members: string[];
  nullifiers: string[];
  offchain: boolean;
  networkName: string;
  timeStamp: number;
  onChainFloppyId?: number | undefined;
  supportsMultipleClaims: boolean;
}

export type DBFloppyDocument = Document<unknown, any, DBFloppy> &
  Omit<
    DBFloppy & {
      _id: Types.ObjectId;
    },
    never
  >;

export interface PortalStorageView {
  contractAddress: string;
  storageLimit: number;
  storageUse: number;
  pro: boolean;
  locked: boolean;
}
