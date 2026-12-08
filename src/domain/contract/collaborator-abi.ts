export const collaboratorFactoryAbi = [
  {
    inputs: [{ internalType: "address", name: "portal", type: "address" }],
    name: "proxyOf",
    outputs: [{ internalType: "address", name: "", type: "address" }],
    stateMutability: "view",
    type: "function",
  },
] as const;

export const collaboratorAbi = [
  {
    inputs: [{ internalType: "string", name: "did", type: "string" }],
    name: "resolveDid",
    outputs: [
      { internalType: "address", name: "member", type: "address" },
      { internalType: "address", name: "agent", type: "address" },
      { internalType: "bool", name: "active", type: "bool" },
    ],
    stateMutability: "view",
    type: "function",
  },
] as const;
