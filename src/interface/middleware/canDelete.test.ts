jest.mock("../../domain/contract", () => ({ getCollaboratorProxy: jest.fn() }));
jest.mock("../../infra/logger", () => ({ logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn() } }));
jest.mock("../../infra/reporter", () => ({ reportError: jest.fn().mockResolvedValue(undefined) }));
jest.mock("../../domain/limit/getStorageUse", () => ({ getStorageUse: jest.fn() }));
jest.mock("../../domain/limit/docUsage", () => ({ flagPortalForRebuild: jest.fn() }));
jest.mock("../../domain/workspace", () => ({ resolveWorkspaceStatus: jest.fn() }));

import { Response } from "express";
import { getCollaboratorProxy } from "../../domain/contract";
import { CustomRequest } from "../../types";
import { canDelete } from "./canDelete";
import { canCheckLimit } from "./canCheckLimit";
import { canCheckLimitUse } from "./canCheckLimitUse";
import { canCommunityPublish } from "./canCommunityPublish";
import { canPrivateUpload } from "./canPrivateUpload";
import { canUpdateLimit } from "./canUpdateLimit";
import { canUpload } from "./canUpload";
import { isAuthenticated } from "./isAuthenticated";

const asMock = <T>(fn: T) => fn as unknown as jest.Mock;
const PORTAL = "0x1A592FAf20Dd976fcbb5Fc829d504F2bfbE87E3B";
const signedIn = { isAuthenticated: true, contractAddress: PORTAL, invokerAddress: "0xinvoker" } as unknown as CustomRequest;
const res = {} as Response;

describe("canDelete", () => {
  // clearAllMocks, not resetAllMocks: a reset would drop reportError's resolved promise.
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("refuses every caller on a Collaborator Portal", async () => {
    asMock(getCollaboratorProxy).mockResolvedValue("0x0000000000000000000000000000000000000bb1");
    const next = jest.fn();
    await expect(canDelete(signedIn, res, next)).rejects.toMatchObject({ code: 403 });
    expect(next).not.toHaveBeenCalled();
  });

  it("refuses when the proxy read throws", async () => {
    asMock(getCollaboratorProxy).mockRejectedValue(new Error("rpc down"));
    const next = jest.fn();
    await expect(canDelete(signedIn, res, next)).rejects.toMatchObject({
      code: 503,
      message: "Could not verify the Portal, try again shortly",
    });
    expect(next).not.toHaveBeenCalled();
  });

  it("keeps today's behaviour on a Portal without a proxy", async () => {
    asMock(getCollaboratorProxy).mockResolvedValue(null);
    const next = jest.fn();
    await canDelete(signedIn, res, next);
    expect(next).toHaveBeenCalled();
    expect(getCollaboratorProxy).toHaveBeenCalledWith(PORTAL, { fresh: true });
  });
});

describe("auth guards when a chain read needed to authenticate failed", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  const unavailable = () =>
    ({ isAuthenticated: false, authUnavailable: true, contractAddress: PORTAL, invokerAddress: "0xinvoker" }) as unknown as CustomRequest;

  it.each([
    ["canDelete", canDelete],
    ["canCheckLimit", canCheckLimit],
    ["canCheckLimitUse", canCheckLimitUse],
    ["canCommunityPublish", canCommunityPublish],
    ["canPrivateUpload", canPrivateUpload],
    ["canUpdateLimit", canUpdateLimit],
    ["canUpload", canUpload],
    ["isAuthenticated", isAuthenticated],
  ])("%s answers 503 with Retry-After, never 401 or 403, and never lets the request through", async (_name, guard) => {
    const set = jest.fn();
    const next = jest.fn();
    await expect(guard(unavailable(), { set } as unknown as Response, next)).rejects.toMatchObject({ code: 503 });
    expect(set).toHaveBeenCalledWith("Retry-After", "5");
    expect(next).not.toHaveBeenCalled();
    expect(getCollaboratorProxy).not.toHaveBeenCalled();
  });

  it("keeps a refusal a refusal when no read failed", async () => {
    const set = jest.fn();
    const next = jest.fn();
    const refused = { isAuthenticated: false, contractAddress: PORTAL, invokerAddress: "0xinvoker" } as unknown as CustomRequest;
    await expect(canUpload(refused, { set } as unknown as Response, next)).rejects.toMatchObject({ code: 403 });
    expect(set).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });
});
