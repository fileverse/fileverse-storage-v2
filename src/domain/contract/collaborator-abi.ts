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
    inputs: [{ internalType: "address", name: "memberOrAgent", type: "address" }],
    name: "didOf",
    outputs: [{ internalType: "string", name: "", type: "string" }],
    stateMutability: "view",
    type: "function",
  },
  {
    inputs: [{ internalType: "address", name: "member", type: "address" }],
    name: "isMember",
    outputs: [{ internalType: "bool", name: "", type: "bool" }],
    stateMutability: "view",
    type: "function",
  },
  {
    inputs: [{ internalType: "address", name: "agent", type: "address" }],
    name: "agentOf",
    outputs: [
      { internalType: "address", name: "member", type: "address" },
      { internalType: "bool", name: "canWrite", type: "bool" },
      { internalType: "bool", name: "active", type: "bool" },
    ],
    stateMutability: "view",
    type: "function",
  },
] as const;
