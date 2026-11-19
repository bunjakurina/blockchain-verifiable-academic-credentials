// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IInstitutionRegistry} from "./IInstitutionRegistry.sol";

enum CredentialStatus {
    None,
    Issued,
    Active,
    Suspended,
    Revoked,
    Expired
}

struct Credential {
    uint256 id;
    uint256 institutionId;
    bytes32 studentIdHash;
    string title;
    bytes32 docHash;
    string ipfsCid;
    CredentialStatus status;
    uint64 issuedAt;
    uint64 expiresAt;
    address issuer;
    uint64 revokedAt;
    string revokeReason;
}

/// @title CredentialRegistry (skeleton)
/// @notice State-changing functions revert with "not implemented". Views return empty values.
contract CredentialRegistry {
    IInstitutionRegistry public immutable institutionRegistry;

    event CredentialIssued(
        uint256 indexed id,
        uint256 indexed institutionId,
        address indexed issuer,
        bytes32 studentIdHash,
        string title,
        bytes32 docHash,
        string ipfsCid,
        uint64 expiresAt
    );

    event CredentialRevoked(uint256 indexed id, address indexed issuer, string revokeReason);

    event StatusChanged(uint256 indexed id, CredentialStatus status);

    /// @param institutionRegistry_ Address of the deployed InstitutionRegistry. Reverts on the zero address.
    constructor(address institutionRegistry_) {
        if (institutionRegistry_ == address(0)) {
            revert("zero address");
        }
        institutionRegistry = IInstitutionRegistry(institutionRegistry_);
    }

    function issueCredential(
        uint256 institutionId,
        bytes32 studentIdHash,
        string calldata title,
        bytes32 docHash,
        string calldata ipfsCid,
        uint64 expiresAt
    ) external returns (uint256) {
        revert("not implemented");
    }

    function revokeCredential(uint256 id, string calldata revokeReason) external {
        revert("not implemented");
    }

    function suspendCredential(uint256 id) external {
        revert("not implemented");
    }

    function reactivateCredential(uint256 id) external {
        revert("not implemented");
    }

    function refreshStatus(uint256 id) external {
        revert("not implemented");
    }

    function getCredential(uint256 id) external view returns (Credential memory credential) {
        return credential;
    }

    function getCredentialInstitution(uint256 id)
        external
        view
        returns (uint256 institutionId, address issuer)
    {
        return (institutionId, issuer);
    }

    function getDocumentHash(uint256 id) external view returns (bytes32 docHash) {
        return docHash;
    }

    function computeStatus(uint256 id) external view returns (CredentialStatus) {
        return CredentialStatus.None;
    }
}
