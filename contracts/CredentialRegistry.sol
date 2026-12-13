// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IInstitutionRegistry, Institution} from "./IInstitutionRegistry.sol";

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

/// @title CredentialRegistry
/// @notice One record per sealed diploma credential. docHash is the SHA-256 of the JCS form of the
///         sealed W3C VC and is unique: the same credential cannot be anchored twice.
///         No personal data is stored: the student is only a salted hash.
contract CredentialRegistry {
    IInstitutionRegistry public immutable institutionRegistry;

    /// @notice Number of credentials ever issued. Ids run from 1 to totalIssued.
    uint256 public totalIssued;

    /// @notice Number of credentials revoked.
    uint256 public totalRevoked;

    mapping(uint256 => Credential) private _credentials;

    /// @dev docHash => credential id (0 = never issued).
    mapping(bytes32 => uint256) private _idByDocHash;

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

    /// @param issuer The credential's original issuer.
    event CredentialRevoked(uint256 indexed id, address indexed issuer, string revokeReason);

    event StatusChanged(uint256 indexed id, CredentialStatus status);

    error ZeroAddress();
    error NotAuthorizedIssuer(address caller);
    error WrongInstitution(address issuer, uint256 institutionId);
    error EmptyStudentIdHash();
    error EmptyDocHash();
    error EmptyTitle();
    error EmptyIpfsCid();
    error InvalidExpiry(uint64 expiresAt);
    error DocHashAlreadyIssued(bytes32 docHash, uint256 id);
    error UnknownCredential(uint256 id);
    error NotIssuerOrInstitutionAdmin(uint256 id, address caller);
    error AlreadyRevoked(uint256 id);
    error InvalidStatus(uint256 id, CredentialStatus current);
    error NotExpired(uint256 id);

    /// @param institutionRegistry_ Address of the deployed InstitutionRegistry. Reverts on the zero address.
    constructor(address institutionRegistry_) {
        if (institutionRegistry_ == address(0)) revert ZeroAddress();
        institutionRegistry = IInstitutionRegistry(institutionRegistry_);
    }

    // ---------------------------------------------------------------------
    // Writes
    // ---------------------------------------------------------------------

    /// @notice Anchors a sealed credential for the caller's institution.
    /// @dev The caller must be an authorized issuer of an Approved institution, and `institutionId`
    ///      must be that institution. `expiresAt` is 0 (never expires) or in the future.
    function issueCredential(
        uint256 institutionId,
        bytes32 studentIdHash,
        string calldata title,
        bytes32 docHash,
        string calldata ipfsCid,
        uint64 expiresAt
    ) external returns (uint256) {
        if (!institutionRegistry.isAuthorizedIssuer(msg.sender)) revert NotAuthorizedIssuer(msg.sender);
        if (institutionRegistry.getIssuerInstitution(msg.sender) != institutionId) {
            revert WrongInstitution(msg.sender, institutionId);
        }
        if (studentIdHash == bytes32(0)) revert EmptyStudentIdHash();
        if (docHash == bytes32(0)) revert EmptyDocHash();
        if (bytes(title).length == 0) revert EmptyTitle();
        if (bytes(ipfsCid).length == 0) revert EmptyIpfsCid();
        if (expiresAt != 0 && expiresAt <= block.timestamp) revert InvalidExpiry(expiresAt);
        uint256 existing = _idByDocHash[docHash];
        if (existing != 0) revert DocHashAlreadyIssued(docHash, existing);

        uint256 id = ++totalIssued;
        Credential storage c = _credentials[id];
        c.id = id;
        c.institutionId = institutionId;
        c.studentIdHash = studentIdHash;
        c.title = title;
        c.docHash = docHash;
        c.ipfsCid = ipfsCid;
        c.status = CredentialStatus.Issued;
        c.issuedAt = uint64(block.timestamp);
        c.expiresAt = expiresAt;
        c.issuer = msg.sender;
        _idByDocHash[docHash] = id;

        emit CredentialIssued(id, institutionId, msg.sender, studentIdHash, title, docHash, ipfsCid, expiresAt);
        return id;
    }

    /// @notice Revokes a credential for good. Allowed from Issued, Active or Suspended.
    function revokeCredential(uint256 id, string calldata revokeReason) external {
        Credential storage c = _getExisting(id);
        _requireIssuerOrInstitutionAdmin(c);
        CredentialStatus stored = c.status;
        if (stored == CredentialStatus.Revoked) revert AlreadyRevoked(id);
        if (stored == CredentialStatus.Expired) revert InvalidStatus(id, stored);

        c.status = CredentialStatus.Revoked;
        c.revokedAt = uint64(block.timestamp);
        c.revokeReason = revokeReason;
        totalRevoked++;

        emit CredentialRevoked(id, c.issuer, revokeReason);
        emit StatusChanged(id, CredentialStatus.Revoked);
    }

    /// @notice Suspends a credential. Allowed only from Issued or Active, and not once it has expired.
    function suspendCredential(uint256 id) external {
        Credential storage c = _getExisting(id);
        _requireIssuerOrInstitutionAdmin(c);
        CredentialStatus current = _computeStatus(c);
        if (current != CredentialStatus.Issued && current != CredentialStatus.Active) {
            revert InvalidStatus(id, current);
        }
        c.status = CredentialStatus.Suspended;
        emit StatusChanged(id, CredentialStatus.Suspended);
    }

    /// @notice Lifts a suspension. Allowed only from Suspended, and not once it has expired. Ends in Active.
    function reactivateCredential(uint256 id) external {
        Credential storage c = _getExisting(id);
        _requireIssuerOrInstitutionAdmin(c);
        CredentialStatus current = _computeStatus(c);
        if (current != CredentialStatus.Suspended) revert InvalidStatus(id, current);
        c.status = CredentialStatus.Active;
        emit StatusChanged(id, CredentialStatus.Active);
    }

    /// @notice Stores Expired once the expiry date has passed. Anyone may call it.
    /// @dev Reverts when computeStatus is not Expired, or when Expired is already stored.
    function refreshStatus(uint256 id) external {
        Credential storage c = _getExisting(id);
        if (c.status == CredentialStatus.Expired || _computeStatus(c) != CredentialStatus.Expired) {
            revert NotExpired(id);
        }
        c.status = CredentialStatus.Expired;
        emit StatusChanged(id, CredentialStatus.Expired);
    }

    // ---------------------------------------------------------------------
    // Reads
    // ---------------------------------------------------------------------

    /// @notice The full record. Reverts on an unknown id. `status` is the stored status: use computeStatus.
    function getCredential(uint256 id) external view returns (Credential memory) {
        return _getExisting(id);
    }

    /// @notice Institution and original issuer of a credential. Reverts on an unknown id.
    function getCredentialInstitution(uint256 id) external view returns (uint256 institutionId, address issuer) {
        Credential storage c = _getExisting(id);
        return (c.institutionId, c.issuer);
    }

    /// @notice The anchored docHash. Reverts on an unknown id.
    function getDocumentHash(uint256 id) external view returns (bytes32) {
        return _getExisting(id).docHash;
    }

    /// @notice The credential id anchored with `docHash`, or 0 when it was never issued.
    function getByDocHash(bytes32 docHash) external view returns (uint256 id) {
        return _idByDocHash[docHash];
    }

    /// @notice The current status: Revoked stays Revoked, then expiry, otherwise the stored status.
    ///         None for an unknown id.
    function computeStatus(uint256 id) external view returns (CredentialStatus) {
        if (id == 0 || id > totalIssued) return CredentialStatus.None;
        return _computeStatus(_credentials[id]);
    }

    // ---------------------------------------------------------------------
    // Internal helpers
    // ---------------------------------------------------------------------

    function _getExisting(uint256 id) private view returns (Credential storage c) {
        if (id == 0 || id > totalIssued) revert UnknownCredential(id);
        c = _credentials[id];
    }

    function _computeStatus(Credential storage c) private view returns (CredentialStatus) {
        if (c.status == CredentialStatus.Revoked) return CredentialStatus.Revoked;
        if (c.expiresAt != 0 && block.timestamp >= c.expiresAt) return CredentialStatus.Expired;
        return c.status;
    }

    /// @dev The original issuer, or the current admin of the credential's institution.
    function _requireIssuerOrInstitutionAdmin(Credential storage c) private view {
        if (msg.sender == c.issuer) return;
        Institution memory inst = institutionRegistry.getInstitution(c.institutionId);
        if (msg.sender != inst.admin) revert NotIssuerOrInstitutionAdmin(c.id, msg.sender);
    }
}
