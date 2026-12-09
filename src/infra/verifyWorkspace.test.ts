jest.mock("../domain/contract", () => ({ getCollaboratorProxy: jest.fn() }));
jest.mock("./collaboratorAuth", () => ({ verifyCollaboratorInvoker: jest.fn() }));
jest.mock("./logger", () => ({ logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn() } }));

import { Hex } from "viem";
import { getCollaboratorProxy } from "../domain/contract";
import { verifyCollaboratorInvoker } from "./collaboratorAuth";
import { verifyWorkspace } from "./verifyWorkspace";

const asMock = <T>(fn: T) => fn as unknown as jest.Mock;

const PORTAL: Hex = "0x1A592FAf20Dd976fcbb5Fc829d504F2bfbE87E3B";
const OTHER: Hex = "0xBbB5fc829D504F2BFbE87e3B1A592fAF20DD976F";
const PROXY: Hex = "0x0000000000000000000000000000000000000Bb1";
const MEMBER_KEY: Hex = "0x0000000000000000000000000000000000000A11";
const OK = { ok: true, actualContractAddress: PORTAL };

const run = async (headers: Record<string, string>) => {
  const req = { headers } as any;
  const next = jest.fn();
  await verifyWorkspace(req, {} as any, next);
  return { req, next };
};

const v1 = (extra: Record<string, string> = {}) => ({
  contract: PORTAL,
  invoker: MEMBER_KEY,
  chain: "11155111",
  authorization: "Bearer t",
  ...extra,
});

beforeEach(() => {
  jest.resetAllMocks();
  asMock(getCollaboratorProxy).mockResolvedValue(PROXY);
  asMock(verifyCollaboratorInvoker).mockResolvedValue(OK);
});

describe("verifyWorkspace", () => {
  it("authenticates v1 headers for a Portal with a proxy", async () => {
    const { req, next } = await run(v1());
    expect(req.isAuthenticated).toBe(true);
    expect(req.contractAddress).toBe(PORTAL);
    expect(req.contractAddresses).toEqual([PORTAL]);
    expect(req.invokerAddress).toBe(MEMBER_KEY);
    expect(req.chainId).toBe("11155111");
    expect(next).toHaveBeenCalledTimes(1);
    expect(verifyCollaboratorInvoker).toHaveBeenCalledWith("t", { contractAddress: PORTAL, proxy: PROXY }, MEMBER_KEY);
    expect(getCollaboratorProxy).toHaveBeenCalledWith(PORTAL, { fresh: true });
  });

  it("reads v2 meta and the x-invoker-address header", async () => {
    const meta = [{ contractAddress: PORTAL, version: "v2" }];
    const { req, next } = await run({
      "x-contract-meta": Buffer.from(JSON.stringify(meta)).toString("base64"),
      "x-invoker-address": MEMBER_KEY,
      chain: "11155111",
      authorization: "Bearer t",
    });
    expect(req.contractMeta).toEqual(meta);
    expect(req.invokerAddress).toBe(MEMBER_KEY);
    expect(req.isAuthenticated).toBe(true);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("does not authenticate a Portal without a proxy", async () => {
    asMock(getCollaboratorProxy).mockResolvedValue(null);
    const { req, next } = await run(v1());
    expect(req.isAuthenticated).toBe(false);
    expect(verifyCollaboratorInvoker).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("does not authenticate two contracts and reads no chain", async () => {
    const { req } = await run(v1({ contract: `${PORTAL},${OTHER}` }));
    expect(req.isAuthenticated).toBe(false);
    expect(getCollaboratorProxy).not.toHaveBeenCalled();
  });

  it("does not authenticate when the proxy read throws, and still calls next", async () => {
    asMock(getCollaboratorProxy).mockRejectedValue(new Error("rpc"));
    const { req, next } = await run(v1());
    expect(req.isAuthenticated).toBe(false);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("does not authenticate without a token and reads no chain", async () => {
    const { authorization: _a, ...headers } = v1();
    const { req, next } = await run(headers);
    expect(req.isAuthenticated).toBe(false);
    expect(getCollaboratorProxy).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
  });
});
