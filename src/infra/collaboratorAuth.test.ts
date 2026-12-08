jest.mock("../domain/contract", () => ({
  getCollaboratorKeys: jest.fn(),
  getCollaboratorProxy: jest.fn(),
  getPortalOwner: jest.fn(),
  resolveCollaboratorDid: jest.fn(),
  holdsActiveDid: jest.requireActual("../domain/contract/did-holder").holdsActiveDid,
}));
jest.mock("./ucanUtils");
jest.mock("./logger", () => ({ logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn() } }));

import { Hex, zeroAddress } from "viem";
import {
  getCollaboratorKeys,
  getCollaboratorProxy,
  getPortalOwner,
  resolveCollaboratorDid,
} from "../domain/contract";
import { extractClaimedRootIssuer, verifyUcanForContract } from "./ucanUtils";
import {
  splitByCollaborator,
  verifyCollaboratorContracts,
  verifyCollaboratorInvoker,
} from "./collaboratorAuth";

const asMock = <T>(fn: T) => fn as unknown as jest.Mock;

const PORTAL: Hex = "0x1A592FAf20Dd976fcbb5Fc829d504F2bfbE87E3B";
const OTHER_PORTAL: Hex = "0xBbB5fc829D504F2BFbE87e3B1A592fAF20DD976F";
const PROXY: Hex = "0x0000000000000000000000000000000000000Bb1";
const MEMBER: Hex = "0x0000000000000000000000000000000000000A11";
const AGENT: Hex = "0x0000000000000000000000000000000000000A22";
const ADMIN_SA: Hex = "0x0000000000000000000000000000000000000A33";
const DID = "did:key:zCaller";
const TOKEN = "ucan-token";
const CONTRACT = { contractAddress: PORTAL, proxy: PROXY };
const OK = { ok: true, actualContractAddress: PORTAL };

beforeEach(() => {
  jest.resetAllMocks();
  asMock(extractClaimedRootIssuer).mockReturnValue(DID);
  asMock(verifyUcanForContract).mockResolvedValue(OK);
  asMock(getCollaboratorKeys).mockResolvedValue("");
  asMock(getPortalOwner).mockResolvedValue(ADMIN_SA);
});

describe("verifyCollaboratorInvoker", () => {
  it("accepts a member's own active DID sent with the member's key", async () => {
    asMock(resolveCollaboratorDid).mockResolvedValue({ member: MEMBER, agent: zeroAddress, active: true });
    await expect(verifyCollaboratorInvoker(TOKEN, CONTRACT, MEMBER)).resolves.toEqual(OK);
    expect(verifyUcanForContract).toHaveBeenCalledWith(TOKEN, PORTAL, DID);
  });

  it("accepts an agent's DID only with the agent's key", async () => {
    asMock(resolveCollaboratorDid).mockResolvedValue({ member: MEMBER, agent: AGENT, active: true });
    await expect(verifyCollaboratorInvoker(TOKEN, CONTRACT, AGENT)).resolves.toEqual(OK);
    await expect(verifyCollaboratorInvoker(TOKEN, CONTRACT, MEMBER)).resolves.toMatchObject({ ok: false });
  });

  it("refuses an inactive DID", async () => {
    asMock(resolveCollaboratorDid).mockResolvedValue({ member: MEMBER, agent: zeroAddress, active: false });
    await expect(verifyCollaboratorInvoker(TOKEN, CONTRACT, MEMBER)).resolves.toMatchObject({ ok: false });
  });

  it("makes no chain read when the token does not verify", async () => {
    asMock(verifyUcanForContract).mockResolvedValue({ ok: false, actualContractAddress: null });
    await expect(verifyCollaboratorInvoker(TOKEN, CONTRACT, MEMBER)).resolves.toMatchObject({ ok: false });
    expect(resolveCollaboratorDid).not.toHaveBeenCalled();
    expect(getPortalOwner).not.toHaveBeenCalled();
    expect(getCollaboratorKeys).not.toHaveBeenCalled();
  });

  it("refuses the proxy's own address (the shared DID) before any read", async () => {
    await expect(verifyCollaboratorInvoker(TOKEN, CONTRACT, PROXY)).resolves.toMatchObject({ ok: false });
    expect(resolveCollaboratorDid).not.toHaveBeenCalled();
    expect(getCollaboratorKeys).not.toHaveBeenCalled();
  });

  it("accepts the Portal owner's DID from the AdminSA", async () => {
    asMock(resolveCollaboratorDid).mockResolvedValue({ member: zeroAddress, agent: zeroAddress, active: false });
    asMock(getCollaboratorKeys).mockResolvedValue(DID);
    await expect(verifyCollaboratorInvoker(TOKEN, CONTRACT, ADMIN_SA)).resolves.toEqual(OK);
    expect(getCollaboratorKeys).toHaveBeenCalledWith(ADMIN_SA, PORTAL, { bypassCache: true });
  });

  it("refuses a Portal collaborator who is not the owner, even with a matching DID", async () => {
    asMock(resolveCollaboratorDid).mockResolvedValue({ member: zeroAddress, agent: zeroAddress, active: false });
    asMock(getCollaboratorKeys).mockResolvedValue(DID);
    await expect(verifyCollaboratorInvoker(TOKEN, CONTRACT, MEMBER)).resolves.toMatchObject({ ok: false });
    expect(getCollaboratorKeys).not.toHaveBeenCalled();
  });

  it("refuses when the owner read fails", async () => {
    asMock(resolveCollaboratorDid).mockResolvedValue({ member: zeroAddress, agent: zeroAddress, active: false });
    asMock(getPortalOwner).mockResolvedValue(null);
    await expect(verifyCollaboratorInvoker(TOKEN, CONTRACT, ADMIN_SA)).resolves.toMatchObject({ ok: false });
    expect(getCollaboratorKeys).not.toHaveBeenCalled();
  });

  it("refuses a token without a claimed issuer", async () => {
    asMock(extractClaimedRootIssuer).mockReturnValue(null);
    await expect(verifyCollaboratorInvoker(TOKEN, CONTRACT, MEMBER)).resolves.toMatchObject({ ok: false });
  });

  it("refuses someone else's active DID", async () => {
    asMock(resolveCollaboratorDid).mockResolvedValue({ member: MEMBER, agent: zeroAddress, active: true });
    await expect(verifyCollaboratorInvoker(TOKEN, CONTRACT, AGENT)).resolves.toMatchObject({ ok: false });
  });

  it("refuses the proxy address in any letter case", async () => {
    await expect(
      verifyCollaboratorInvoker(TOKEN, CONTRACT, PROXY.toLowerCase() as Hex)
    ).resolves.toMatchObject({ ok: false });
    expect(resolveCollaboratorDid).not.toHaveBeenCalled();
  });

  it("denies on a failed resolveDid read and does not fall back to collaboratorKeys", async () => {
    asMock(resolveCollaboratorDid).mockRejectedValue(new Error("rpc down"));
    await expect(verifyCollaboratorInvoker(TOKEN, CONTRACT, MEMBER)).resolves.toMatchObject({ ok: false });
    expect(getCollaboratorKeys).not.toHaveBeenCalled();
  });
});

describe("verifyCollaboratorContracts", () => {
  it("returns the first Portal that accepts the caller", async () => {
    asMock(resolveCollaboratorDid).mockResolvedValue({ member: MEMBER, agent: zeroAddress, active: true });
    asMock(verifyUcanForContract)
      .mockResolvedValueOnce({ ok: false, actualContractAddress: null })
      .mockResolvedValueOnce({ ok: true, actualContractAddress: OTHER_PORTAL });
    const result = await verifyCollaboratorContracts(
      TOKEN,
      [CONTRACT, { contractAddress: OTHER_PORTAL, proxy: PROXY }],
      MEMBER
    );
    expect(result).toEqual({ ok: true, actualContractAddress: OTHER_PORTAL });
  });

  it("denies when no Portal accepts the caller", async () => {
    asMock(resolveCollaboratorDid).mockResolvedValue({ member: MEMBER, agent: zeroAddress, active: false });
    await expect(verifyCollaboratorContracts(TOKEN, [CONTRACT], MEMBER)).resolves.toMatchObject({ ok: false });
  });
});

describe("splitByCollaborator", () => {
  it("leaves a Portal whose proxy read throws out of both lists", async () => {
    asMock(getCollaboratorProxy).mockImplementation(async (portal: Hex) => {
      if (portal === PORTAL) throw new Error("rpc down");
      return null;
    });
    await expect(splitByCollaborator([PORTAL, OTHER_PORTAL])).resolves.toEqual({
      proxied: [],
      plain: [OTHER_PORTAL],
    });
  });
});
