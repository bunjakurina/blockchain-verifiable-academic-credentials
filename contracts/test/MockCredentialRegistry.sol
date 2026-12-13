// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {CredentialStatus} from "../CredentialRegistry.sol";

/// @notice Test double with the read functions VerificationLog uses from CredentialRegistry.
///         Used only in test/VerificationLog.ts until CredentialRegistry's logic is in place.
contract MockCredentialRegistry {
    struct Entry {
        uint256 institutionId;
        address issuer;
        bytes32 docHash;
        CredentialStatus status;
    }

    mapping(uint256 => Entry) private _entries;

    function setCredential(
        uint256 id,
        uint256 institutionId,
        address issuer,
        bytes32 docHash,
        CredentialStatus status
    ) external {
        _entries[id] = Entry(institutionId, issuer, docHash, status);
    }

    function setStatus(uint256 id, CredentialStatus status) external {
        _entries[id].status = status;
    }

    function computeStatus(uint256 id) external view returns (CredentialStatus) {
        return _entries[id].status;
    }

    function getCredentialInstitution(uint256 id) external view returns (uint256 institutionId, address issuer) {
        return (_entries[id].institutionId, _entries[id].issuer);
    }

    function getDocumentHash(uint256 id) external view returns (bytes32) {
        return _entries[id].docHash;
    }
}
