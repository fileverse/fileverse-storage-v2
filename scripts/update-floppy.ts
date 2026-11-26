// Usage: set SHORT_CODE and NEW_MAX_COUNT, then `npx ts-node --transpile-only scripts/update-floppy.ts`
import { AgentInstance } from "../src/infra/smart-agent";
import { config } from "../src/config";
import { FLOPPY_CONTRACT_ABI } from "../src/data/floppyContractAbi";
import { encodeFunctionData, Hex } from "viem";
import { publicClient } from "../src/domain/contract/viemClient";

const SHORT_CODE = "DEVCON8";
const NEW_MAX_COUNT = 10000n;

const FLOPPY_CONTRACT_ADDRESS = config.FLOPPY_CONTRACT_ADDRESS as Hex;

interface IFloppy {
  id: bigint;
  shortCode: string;
  groupId: bigint;
  maxCount: bigint;
  diskSpace: bigint;
  grantCount: bigint;
  metadataURI: string;
}

const readFloppy = async () =>
  (await publicClient.readContract({
    address: FLOPPY_CONTRACT_ADDRESS,
    abi: FLOPPY_CONTRACT_ABI,
    functionName: "getFloppyByShortCode",
    args: [SHORT_CODE],
  })) as IFloppy;

const main = async () => {
  await AgentInstance.initializeAgentClient();

  const before = await readFloppy();
  console.log(
    `${config.NETWORK} agent ${AgentInstance.getAgentAddress()} ${SHORT_CODE} id ${before.id}: maxCount ${before.maxCount}, grantCount ${before.grantCount}`
  );
  if (NEW_MAX_COUNT <= before.grantCount) {
    throw new Error(
      `NEW_MAX_COUNT ${NEW_MAX_COUNT} must be greater than grantCount ${before.grantCount}`
    );
  }

  const data = encodeFunctionData({
    abi: FLOPPY_CONTRACT_ABI,
    functionName: "updateFloppy",
    args: [before.id, NEW_MAX_COUNT, before.diskSpace, before.metadataURI],
  });

  const userOp = await AgentInstance.executeUserOperationRequest(
    { contractAddress: FLOPPY_CONTRACT_ADDRESS, data },
    1000000
  );
  if (!userOp.success) throw new Error("updateFloppy userOp failed");

  const after = await readFloppy();
  console.log(
    `updated: maxCount ${after.maxCount}, grantCount ${after.grantCount}, diskSpace ${after.diskSpace}, tx ${userOp.receipt.transactionHash}`
  );
};

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err?.shortMessage ?? err?.message ?? "unknown error");
    process.exit(1);
  });
