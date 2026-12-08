import { Hex, zeroAddress } from "viem";

export interface DidHolder {
  member: Hex;
  agent: Hex;
  active: boolean;
}

/** Active, and `address` is the agent for an agent's DID or the member for a member's own DID. */
export const holdsActiveDid = (holder: DidHolder, address: string): boolean =>
  holder.active &&
  address.toLowerCase() ===
    (holder.agent === zeroAddress ? holder.member : holder.agent).toLowerCase();
