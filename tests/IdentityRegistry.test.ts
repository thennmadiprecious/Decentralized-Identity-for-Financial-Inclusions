import { describe, it, expect, beforeEach } from "vitest";
import { stringAsciiCV, uintCV, optionalCV, principalCV, tupleCV, buffCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_IDENTITY_ALREADY_EXISTS = 101;
const ERR_INVALID_DID = 102;
const ERR_INVALID_HASH = 103;
const ERR_INVALID_RECOVERY_KEY = 104;
const ERR_INVALID_STATUS = 105;
const ERR_INVALID_TIMESTAMP = 106;
const ERR_AUTHORITY_NOT_VERIFIED = 107;
const ERR_INVALID_METADATA = 108;
const ERR_INVALID_UPDATE_PARAM = 109;
const ERR_MAX_IDENTITIES_EXCEEDED = 110;
const ERR_INVALID_FEE = 111;
const ERR_RECOVERY_NOT_ALLOWED = 112;
const ERR_STATUS_UPDATE_NOT_ALLOWED = 113;
const ERR_INVALID_EMAIL = 114;
const ERR_INVALID_PHONE = 115;
const ERR_INVALID_LOCATION = 116;
const ERR_INVALID_AGE = 117;
const ERR_INVALID_GENDER = 118;
const ERR_INVALID_OCCUPATION = 119;
const ERR_INVALID_VERIFICATION_LEVEL = 120;

interface Metadata {
  email?: string;
  phone?: string;
  location?: string;
  age?: number;
  gender?: string;
  occupation?: string;
}

interface Identity {
  did: string;
  hash: Buffer;
  createdAt: number;
  status: string;
  recoveryKey?: string;
  metadata: Metadata;
  verificationLevel: number;
}

interface IdentityUpdate {
  updateDid: string;
  updateHash: Buffer;
  updateTimestamp: number;
  updater: string;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class IdentityRegistryMock {
  state: {
    nextIdentityId: number;
    maxIdentities: number;
    registrationFee: number;
    authorityContract: string | null;
    identities: Map<number, Identity>;
    identityUpdates: Map<number, IdentityUpdate>;
    identitiesByDid: Map<string, number>;
  } = {
    nextIdentityId: 0,
    maxIdentities: 1000000,
    registrationFee: 5000,
    authorityContract: null,
    identities: new Map(),
    identityUpdates: new Map(),
    identitiesByDid: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";
  stxTransfers: Array<{ amount: number; from: string; to: string | null }> = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      nextIdentityId: 0,
      maxIdentities: 1000000,
      registrationFee: 5000,
      authorityContract: null,
      identities: new Map(),
      identityUpdates: new Map(),
      identitiesByDid: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
    this.stxTransfers = [];
  }

  setAuthorityContract(contractPrincipal: string): Result<boolean> {
    if (contractPrincipal === "SP000000000000000000002Q6VF78") {
      return { ok: false, value: false };
    }
    if (this.state.authorityContract !== null) {
      return { ok: false, value: false };
    }
    this.state.authorityContract = contractPrincipal;
    return { ok: true, value: true };
  }

  setRegistrationFee(newFee: number): Result<boolean> {
    if (newFee < 0) return { ok: false, value: false };
    if (!this.state.authorityContract) return { ok: false, value: false };
    this.state.registrationFee = newFee;
    return { ok: true, value: true };
  }

  registerIdentity(
    didString: string,
    identityHash: Buffer,
    recoveryAddress?: string,
    meta: Metadata = {},
    verificationLevel: number = 0
  ): Result<number> {
    if (this.state.nextIdentityId >= this.state.maxIdentities) return { ok: false, value: ERR_MAX_IDENTITIES_EXCEEDED };
    if (!didString || didString.length > 42) return { ok: false, value: ERR_INVALID_DID };
    if (identityHash.length !== 32) return { ok: false, value: ERR_INVALID_HASH };
    if (meta.age && meta.age < 18) return { ok: false, value: ERR_INVALID_AGE };
    if (verificationLevel > 5) return { ok: false, value: ERR_INVALID_VERIFICATION_LEVEL };
    if (this.state.identitiesByDid.has(didString)) return { ok: false, value: ERR_IDENTITY_ALREADY_EXISTS };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };

    this.stxTransfers.push({ amount: this.state.registrationFee, from: this.caller, to: this.state.authorityContract });

    const id = this.state.nextIdentityId;
    const identity: Identity = {
      did: didString,
      hash: identityHash,
      createdAt: this.blockHeight,
      status: "active",
      recoveryKey: recoveryAddress,
      metadata: meta,
      verificationLevel,
    };
    this.state.identities.set(id, identity);
    this.state.identitiesByDid.set(didString, id);
    this.state.nextIdentityId++;
    return { ok: true, value: id };
  }

  getIdentity(id: number): Identity | null {
    return this.state.identities.get(id) || null;
  }

  updateIdentity(id: number, updateDid: string, updateHash: Buffer): Result<boolean> {
    const identity = this.state.identities.get(id);
    if (!identity) return { ok: false, value: false };
    if (!updateDid || updateDid.length > 42) return { ok: false, value: ERR_INVALID_DID };
    if (updateHash.length !== 32) return { ok: false, value: ERR_INVALID_HASH };
    if (this.state.identitiesByDid.has(updateDid) && this.state.identitiesByDid.get(updateDid) !== id) {
      return { ok: false, value: ERR_IDENTITY_ALREADY_EXISTS };
    }

    const updated: Identity = {
      ...identity,
      did: updateDid,
      hash: updateHash,
      createdAt: this.blockHeight,
    };
    this.state.identities.set(id, updated);
    this.state.identitiesByDid.delete(identity.did);
    this.state.identitiesByDid.set(updateDid, id);
    this.state.identityUpdates.set(id, {
      updateDid,
      updateHash,
      updateTimestamp: this.blockHeight,
      updater: this.caller,
    });
    return { ok: true, value: true };
  }

  deactivateIdentity(id: number): Result<boolean> {
    const identity = this.state.identities.get(id);
    if (!identity) return { ok: false, value: false };
    const updated: Identity = { ...identity, status: "deactivated" };
    this.state.identities.set(id, updated);
    return { ok: true, value: true };
  }

  recoverIdentity(id: number, newOwner: string): Result<boolean> {
    const identity = this.state.identities.get(id);
    if (!identity || identity.recoveryKey !== this.caller) return { ok: false, value: false };
    const updated: Identity = { ...identity, recoveryKey: newOwner };
    this.state.identities.set(id, updated);
    return { ok: true, value: true };
  }

  getIdentityCount(): Result<number> {
    return { ok: true, value: this.state.nextIdentityId };
  }

  checkIdentityExistence(did: string): Result<boolean> {
    return { ok: true, value: this.state.identitiesByDid.has(did) };
  }

  isValidIdentity(principalToCheck: string): boolean {
    return true;
  }
}

describe("IdentityRegistry", () => {
  let contract: IdentityRegistryMock;

  beforeEach(() => {
    contract = new IdentityRegistryMock();
    contract.reset();
  });

  it("registers an identity successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = Buffer.alloc(32);
    const result = contract.registerIdentity("did:example:123", hash, "ST3RECOVERY", { email: "test@example.com" }, 1);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);
    const identity = contract.getIdentity(0);
    expect(identity?.did).toBe("did:example:123");
    expect(identity?.status).toBe("active");
    expect(identity?.metadata.email).toBe("test@example.com");
    expect(identity?.verificationLevel).toBe(1);
    expect(contract.stxTransfers).toEqual([{ amount: 5000, from: "ST1TEST", to: "ST2TEST" }]);
  });

  it("rejects duplicate DIDs", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = Buffer.alloc(32);
    contract.registerIdentity("did:example:123", hash);
    const result = contract.registerIdentity("did:example:123", hash);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_IDENTITY_ALREADY_EXISTS);
  });

  it("rejects registration without authority contract", () => {
    const hash = Buffer.alloc(32);
    const result = contract.registerIdentity("did:example:123", hash);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_AUTHORITY_NOT_VERIFIED);
  });

  it("rejects invalid DID length", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = Buffer.alloc(32);
    const result = contract.registerIdentity("too-long-did-that-exceeds-forty-two-characters", hash);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_DID);
  });

  it("rejects invalid hash length", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = Buffer.alloc(31);
    const result = contract.registerIdentity("did:example:123", hash);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_HASH);
  });

  it("rejects underage in metadata", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = Buffer.alloc(32);
    const result = contract.registerIdentity("did:example:123", hash, undefined, { age: 17 });
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_AGE);
  });

  it("updates an identity successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = Buffer.alloc(32);
    contract.registerIdentity("old-did", hash);
    const newHash = Buffer.alloc(32, 1);
    const result = contract.updateIdentity(0, "new-did", newHash);
    expect(result.ok).toBe(true);
    const identity = contract.getIdentity(0);
    expect(identity?.did).toBe("new-did");
    const update = contract.state.identityUpdates.get(0);
    expect(update?.updateDid).toBe("new-did");
  });

  it("rejects update for non-existent identity", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = Buffer.alloc(32);
    const result = contract.updateIdentity(99, "new-did", hash);
    expect(result.ok).toBe(false);
  });

  it("deactivates an identity successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = Buffer.alloc(32);
    contract.registerIdentity("did:example:123", hash);
    const result = contract.deactivateIdentity(0);
    expect(result.ok).toBe(true);
    const identity = contract.getIdentity(0);
    expect(identity?.status).toBe("deactivated");
  });

  it("recovers an identity successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = Buffer.alloc(32);
    contract.registerIdentity("did:example:123", hash, "ST3RECOVERY");
    contract.caller = "ST3RECOVERY";
    const result = contract.recoverIdentity(0, "ST4NEW");
    expect(result.ok).toBe(true);
    const identity = contract.getIdentity(0);
    expect(identity?.recoveryKey).toBe("ST4NEW");
  });

  it("rejects recovery by unauthorized caller", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = Buffer.alloc(32);
    contract.registerIdentity("did:example:123", hash, "ST3RECOVERY");
    const result = contract.recoverIdentity(0, "ST4NEW");
    expect(result.ok).toBe(false);
  });

  it("sets registration fee successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.setRegistrationFee(10000);
    expect(result.ok).toBe(true);
    expect(contract.state.registrationFee).toBe(10000);
  });

  it("rejects negative registration fee", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.setRegistrationFee(-1);
    expect(result.ok).toBe(false);
  });

  it("returns correct identity count", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = Buffer.alloc(32);
    contract.registerIdentity("did1", hash);
    contract.registerIdentity("did2", hash);
    const result = contract.getIdentityCount();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(2);
  });

  it("checks identity existence correctly", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = Buffer.alloc(32);
    contract.registerIdentity("did:example:123", hash);
    const result = contract.checkIdentityExistence("did:example:123");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const result2 = contract.checkIdentityExistence("nonexistent");
    expect(result2.ok).toBe(true);
    expect(result2.value).toBe(false);
  });

  it("rejects registration with max identities exceeded", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.state.maxIdentities = 1;
    const hash = Buffer.alloc(32);
    contract.registerIdentity("did1", hash);
    const result = contract.registerIdentity("did2", hash);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_MAX_IDENTITIES_EXCEEDED);
  });

  it("sets authority contract successfully", () => {
    const result = contract.setAuthorityContract("ST2TEST");
    expect(result.ok).toBe(true);
    expect(contract.state.authorityContract).toBe("ST2TEST");
  });

  it("rejects invalid authority contract", () => {
    const result = contract.setAuthorityContract("SP000000000000000000002Q6VF78");
    expect(result.ok).toBe(false);
  });
});