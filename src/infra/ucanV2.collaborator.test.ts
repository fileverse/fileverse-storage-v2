jest.mock("../domain/contract");
jest.mock("./ucanUtils");
jest.mock("./cache", () => ({ cache: { del: jest.fn() } }));
jest.mock("./collaboratorAuth");
jest.mock("./logger", () => ({ logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn() } }));

import { Hex } from "viem";
import { getCollaboratorKeys, getLegacyCollaboratorKeys, markSeenWithoutProxy } from "../domain/contract";
import { validateContracts } from "./ucanUtils";
import { splitByCollaborator, verifyCollaboratorContracts } from "./collaboratorAuth";
import { ContractMeta } from "../types";
import { validateContractAddressV2 } from "./ucanV2";

const asMock = <T>(fn: T) => fn as unknown as jest.Mock;

const INVOKER: Hex = "0x56D2000f7cFf923E74388E6185128741cd063A23";
const PORTAL: Hex = "0x1A592FAf20Dd976fcbb5Fc829d504F2bfbE87E3B";
const PROXY: Hex = "0x0000000000000000000000000000000000000Bb1";
const OK = { ok: true, actualContractAddress: PORTAL };

beforeEach(() => jest.resetAllMocks());

describe("validateContractAddressV2 with Collaborator Portals", () => {
  it("sends a Portal labelled v1 through the Collaborator check and never the legacy path", async () => {
    const meta: ContractMeta[] = [{ contractAddress: PORTAL, version: "v1" } as ContractMeta];
    asMock(splitByCollaborator).mockResolvedValue({
      proxied: [{ contractAddress: PORTAL, proxy: PROXY }],
      plain: [],
    });
    asMock(verifyCollaboratorContracts).mockResolvedValue(OK);
    await expect(validateContractAddressV2(meta, INVOKER, "t")).resolves.toEqual(OK);
    expect(splitByCollaborator).toHaveBeenCalledWith([PORTAL]);
    expect(getLegacyCollaboratorKeys).not.toHaveBeenCalled();
  });

  it("denies a denied Collaborator Portal without reading collaboratorKeys", async () => {
    const meta: ContractMeta[] = [{ contractAddress: PORTAL, version: "v2" } as ContractMeta];
    asMock(splitByCollaborator).mockResolvedValue({
      proxied: [{ contractAddress: PORTAL, proxy: PROXY }],
      plain: [],
    });
    asMock(verifyCollaboratorContracts).mockResolvedValue({ ok: false, actualContractAddress: null });
    await expect(validateContractAddressV2(meta, INVOKER, "t")).resolves.toMatchObject({ ok: false });
    expect(getCollaboratorKeys).not.toHaveBeenCalled();
    expect(getLegacyCollaboratorKeys).not.toHaveBeenCalled();
    expect(validateContracts).not.toHaveBeenCalled();
  });

  it("returns the plain Portal's result when a Collaborator Portal denies, and reads only the plain address", async () => {
    const PLAIN: Hex = "0xBbB5fc829D504F2BFbE87e3B1A592fAF20DD976F";
    const meta = [
      { contractAddress: PORTAL, version: "v2" },
      { contractAddress: PLAIN, version: "v2" },
    ] as ContractMeta[];
    asMock(splitByCollaborator).mockResolvedValue({
      proxied: [{ contractAddress: PORTAL, proxy: PROXY }],
      plain: [PLAIN],
    });
    asMock(verifyCollaboratorContracts).mockResolvedValue({ ok: false, actualContractAddress: null });
    asMock(getCollaboratorKeys).mockResolvedValue("did:key:zPlain");
    const plainOk = { ok: true, actualContractAddress: PLAIN };
    asMock(validateContracts).mockResolvedValue(plainOk);

    await expect(validateContractAddressV2(meta, INVOKER, "t")).resolves.toEqual(plainOk);
    expect(getCollaboratorKeys).toHaveBeenCalledTimes(1);
    expect(getCollaboratorKeys).toHaveBeenCalledWith(INVOKER, PLAIN);
    expect(getLegacyCollaboratorKeys).not.toHaveBeenCalled();
    expect(validateContracts).toHaveBeenCalledWith(
      [{ contractAddress: PLAIN, invokerDid: "did:key:zPlain" }],
      "t"
    );
    expect(markSeenWithoutProxy).toHaveBeenCalledWith(PLAIN);
  });
});
