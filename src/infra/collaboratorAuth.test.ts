jest.mock("../domain/contract", () => ({
  getCollaboratorKeys: jest.fn(),
  getCollaboratorProxy: jest.fn(),
  getPortalOwner: jest.fn(),
  markSeenWithoutProxy: jest.fn(),
  readCollaboratorAccount: jest.fn(),
}));
jest.mock("./ucanUtils");
jest.mock("./logger", () => ({ logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn() } }));

import { Hex, zeroAddress } from "viem";
import {
  getCollaboratorKeys,
  getCollaboratorProxy,
  getPortalOwner,
  markSeenWithoutProxy,
  readCollaboratorAccount,
} from "../domain/contract";
import { extractClaimedRootIssuer, verifyUcanForContract } from "./ucanUtils";
import {
  ChainReadUnavailableError,
  isRefusedOnLegacyRoute,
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
const NO_AGENT = { member: zeroAddress, canWrite: false, active: false };
const MEMBER_ACCOUNT = { did: DID, member: true, agent: null };
const NO_ACCOUNT = { did: "", member: false, agent: NO_AGENT };

beforeEach(() => {
  jest.resetAllMocks();
  asMock(extractClaimedRootIssuer).mockReturnValue(DID);
  asMock(verifyUcanForContract).mockResolvedValue(OK);
  asMock(getCollaboratorKeys).mockResolvedValue("");
  asMock(getPortalOwner).mockResolvedValue(ADMIN_SA);
});

describe("verifyCollaboratorInvoker", () => {
  it("accepts a member's own active DID sent with the member's key", async () => {
    asMock(readCollaboratorAccount).mockResolvedValue(MEMBER_ACCOUNT);
    await expect(verifyCollaboratorInvoker(TOKEN, CONTRACT, MEMBER)).resolves.toEqual(OK);
    expect(verifyUcanForContract).toHaveBeenCalledWith(TOKEN, PORTAL, DID);
  });

  it("accepts an agent's DID only with the agent's key", async () => {
    asMock(readCollaboratorAccount).mockImplementation(async (_proxy: Hex, address: Hex) =>
      address === AGENT
        ? { did: DID, member: false, agent: { member: MEMBER, canWrite: true, active: true } }
        : { did: "did:key:zMemberOwn", member: true, agent: null }
    );
    await expect(verifyCollaboratorInvoker(TOKEN, CONTRACT, AGENT)).resolves.toEqual(OK);
    await expect(verifyCollaboratorInvoker(TOKEN, CONTRACT, MEMBER)).resolves.toMatchObject({ ok: false });
  });

  it("refuses an inactive DID", async () => {
    asMock(readCollaboratorAccount).mockResolvedValue({ did: DID, member: false, agent: NO_AGENT });
    await expect(verifyCollaboratorInvoker(TOKEN, CONTRACT, MEMBER)).resolves.toMatchObject({ ok: false });
  });

  it("makes no chain read when the token does not verify", async () => {
    asMock(verifyUcanForContract).mockResolvedValue({ ok: false, actualContractAddress: null });
    await expect(verifyCollaboratorInvoker(TOKEN, CONTRACT, MEMBER)).resolves.toMatchObject({ ok: false });
    expect(readCollaboratorAccount).not.toHaveBeenCalled();
    expect(getPortalOwner).not.toHaveBeenCalled();
    expect(getCollaboratorKeys).not.toHaveBeenCalled();
  });

  it("refuses the proxy's own address (the shared DID) before any read", async () => {
    await expect(verifyCollaboratorInvoker(TOKEN, CONTRACT, PROXY)).resolves.toMatchObject({ ok: false });
    expect(readCollaboratorAccount).not.toHaveBeenCalled();
    expect(getCollaboratorKeys).not.toHaveBeenCalled();
  });

  it("accepts the Portal owner's DID from the AdminSA", async () => {
    asMock(readCollaboratorAccount).mockResolvedValue(NO_ACCOUNT);
    asMock(getCollaboratorKeys).mockResolvedValue(DID);
    await expect(verifyCollaboratorInvoker(TOKEN, CONTRACT, ADMIN_SA)).resolves.toEqual(OK);
    expect(getCollaboratorKeys).toHaveBeenCalledWith(ADMIN_SA, PORTAL, { bypassCache: true });
  });

  it("refuses a Portal collaborator who is not the owner, even with a matching DID", async () => {
    asMock(readCollaboratorAccount).mockResolvedValue(NO_ACCOUNT);
    asMock(getCollaboratorKeys).mockResolvedValue(DID);
    await expect(verifyCollaboratorInvoker(TOKEN, CONTRACT, MEMBER)).resolves.toMatchObject({ ok: false });
    expect(getCollaboratorKeys).not.toHaveBeenCalled();
  });

  it("answers unavailable, never allowed, when the owner read fails", async () => {
    asMock(readCollaboratorAccount).mockResolvedValue(NO_ACCOUNT);
    asMock(getPortalOwner).mockResolvedValue(null);
    await expect(verifyCollaboratorInvoker(TOKEN, CONTRACT, ADMIN_SA)).rejects.toBeInstanceOf(ChainReadUnavailableError);
    expect(getCollaboratorKeys).not.toHaveBeenCalled();
  });

  it("answers unavailable, never allowed, when the owner's key read fails", async () => {
    asMock(readCollaboratorAccount).mockResolvedValue(NO_ACCOUNT);
    asMock(getCollaboratorKeys).mockResolvedValue(null);
    await expect(verifyCollaboratorInvoker(TOKEN, CONTRACT, ADMIN_SA)).rejects.toBeInstanceOf(ChainReadUnavailableError);
  });

  it("refuses a token without a claimed issuer", async () => {
    asMock(extractClaimedRootIssuer).mockReturnValue(null);
    await expect(verifyCollaboratorInvoker(TOKEN, CONTRACT, MEMBER)).resolves.toMatchObject({ ok: false });
  });

  it("refuses someone else's active DID", async () => {
    asMock(readCollaboratorAccount).mockResolvedValue({ did: "did:key:zSomeoneElse", member: true, agent: null });
    await expect(verifyCollaboratorInvoker(TOKEN, CONTRACT, AGENT)).resolves.toMatchObject({ ok: false });
    expect(readCollaboratorAccount).toHaveBeenCalledWith(PROXY, AGENT);
  });

  it("refuses the proxy address in any letter case", async () => {
    await expect(
      verifyCollaboratorInvoker(TOKEN, CONTRACT, PROXY.toLowerCase() as Hex)
    ).resolves.toMatchObject({ ok: false });
    expect(readCollaboratorAccount).not.toHaveBeenCalled();
  });

  it("answers unavailable on a failed account read and does not fall back to collaboratorKeys", async () => {
    asMock(readCollaboratorAccount).mockRejectedValue(new Error("rpc down"));
    await expect(verifyCollaboratorInvoker(TOKEN, CONTRACT, MEMBER)).rejects.toBeInstanceOf(ChainReadUnavailableError);
    expect(getPortalOwner).not.toHaveBeenCalled();
    expect(getCollaboratorKeys).not.toHaveBeenCalled();
  });
});

describe("isRefusedOnLegacyRoute", () => {
  it("refuses the Portal proxy as invoker, in any case", async () => {
    asMock(getCollaboratorProxy).mockResolvedValue(PROXY);
    asMock(getPortalOwner).mockResolvedValue(ADMIN_SA);
    await expect(isRefusedOnLegacyRoute(PORTAL, PROXY.toUpperCase().replace("0X", "0x") as Hex)).resolves.toBe(true);
  });

  it("once the Portal has a proxy, lets only the Portal owner through", async () => {
    asMock(getCollaboratorProxy).mockResolvedValue(PROXY);
    asMock(getPortalOwner).mockResolvedValue(ADMIN_SA);
    await expect(isRefusedOnLegacyRoute(PORTAL, ADMIN_SA)).resolves.toBe(false);
    await expect(isRefusedOnLegacyRoute(PORTAL, MEMBER)).resolves.toBe(true);
  });

  it("answers unavailable, never allowed, when the Portal owner read fails", async () => {
    asMock(getCollaboratorProxy).mockResolvedValue(PROXY);
    asMock(getPortalOwner).mockResolvedValue(null);
    await expect(isRefusedOnLegacyRoute(PORTAL, ADMIN_SA)).rejects.toBeInstanceOf(ChainReadUnavailableError);
    expect(markSeenWithoutProxy).not.toHaveBeenCalled();
  });

  it("marks a Portal seen without a proxy and lets anyone through", async () => {
    asMock(getCollaboratorProxy).mockResolvedValue(null);
    await expect(isRefusedOnLegacyRoute(PORTAL, MEMBER)).resolves.toBe(false);
    expect(markSeenWithoutProxy).toHaveBeenCalledWith(PORTAL);
  });

  it("answers unavailable, never allowed, when the proxy read fails", async () => {
    asMock(getCollaboratorProxy).mockRejectedValue(new Error("rpc"));
    await expect(isRefusedOnLegacyRoute(PORTAL, ADMIN_SA)).rejects.toBeInstanceOf(ChainReadUnavailableError);
    expect(markSeenWithoutProxy).not.toHaveBeenCalled();
    expect(getPortalOwner).not.toHaveBeenCalled();
  });
});
