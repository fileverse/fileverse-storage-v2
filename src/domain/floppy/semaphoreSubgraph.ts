import axios from "axios";
import { config } from "../../config";
import { publicClient } from "../contract/viemClient";
import { Hex } from "viem";

const SEMAPHORE_SUBGRAPH_URL = config.SEMAPHORE_SUBGRAPH_URL as string;
const SEMAPHORE_CONTRACT_ADDRESS = config.SEMAPHORE_CONTRACT_ADDRESS as Hex;

// The Graph gateway rejects `first` above 3600, so members are fetched in pages.
const MEMBERS_PAGE_SIZE = 1000;

const MEMBERS_QUERY = `query ($id: ID!, $from: Int!) {
  groups(where: { id: $id }) {
    members(first: ${MEMBERS_PAGE_SIZE}, orderBy: index, where: { index_gte: $from }) {
      index
      identityCommitment
    }
  }
}`;

export const getGroupMembers = async (groupId: string) => {
  const size = Number(await getMerkleTreeSize(groupId));
  const members: string[] = [];
  let from = 0;

  while (members.length < size) {
    const response = await axios.post(
      SEMAPHORE_SUBGRAPH_URL,
      { query: MEMBERS_QUERY, variables: { id: groupId, from } },
      { headers: { "Content-Type": "application/json" } }
    );
    if (response.data?.errors) {
      throw new Error(
        `Semaphore subgraph error: ${response.data.errors[0]?.message}`
      );
    }

    const page: { index: number; identityCommitment: string }[] =
      response.data?.data?.groups?.[0]?.members ?? [];
    members.push(...page.map((member) => member.identityCommitment));
    if (page.length < MEMBERS_PAGE_SIZE) break;
    from = page[page.length - 1].index + 1;
  }

  return members;
};

export const getMerkleTreeSize = async (groupId: string) => {
  const size = await publicClient.readContract({
    address: SEMAPHORE_CONTRACT_ADDRESS,
    abi: [
      {
        inputs: [{ internalType: "uint256", name: "groupId", type: "uint256" }],
        name: "getMerkleTreeSize",
        outputs: [{ internalType: "uint256", name: "", type: "uint256" }],
        stateMutability: "view",
        type: "function",
      },
    ],
    functionName: "getMerkleTreeSize",
    args: [BigInt(groupId)],
  });

  return size.toString();
};
