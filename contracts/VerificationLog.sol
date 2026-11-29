// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IInstitutionRegistry} from "./IInstitutionRegistry.sol";
import {CredentialRegistry} from "./CredentialRegistry.sol";

enum VerificationResult {
    UnknownId,
    EmptyHash,
    Revoked,
    Expired,
    Suspended,
    InstitutionInactive,
    HashMismatch,
    Valid
}

struct Verification {
    uint256 credentialId;
    address verifier;
    bytes32 docHash;
    VerificationResult result;
    uint64 verifiedAt;
}

contract VerificationLog {
    CredentialRegistry public immutable credentialRegistry;
    IInstitutionRegistry public immutable institutionRegistry;

    event CredentialVerified(
        uint256 indexed credentialId,
        address indexed verifier,
        bytes32 docHash,
        VerificationResult result
    );

    constructor(address credentialRegistry_, address institutionRegistry_) {
        if (credentialRegistry_ == address(0) || institutionRegistry_ == address(0)) {
            revert("zero address");
        }
        credentialRegistry = CredentialRegistry(credentialRegistry_);
        institutionRegistry = IInstitutionRegistry(institutionRegistry_);
    }

    function verifyCredential(uint256 credentialId, bytes32 docHash) external returns (VerificationResult) {
        revert("not implemented");
    }

    function getVerificationCount(uint256 credentialId) external view returns (uint256 count) {
        return count;
    }

    function getVerifications(uint256 credentialId) external view returns (Verification[] memory verifications) {
        return verifications;
    }
}
