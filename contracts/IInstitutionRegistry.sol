// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

enum InstitutionStatus {
    None,
    Pending,
    Approved,
    Suspended,
    Closed
}

struct Institution {
    uint256 id;
    string name;
    string metadataCid;
    address admin;
    InstitutionStatus status;
    uint64 registeredAt;
}

/// @notice A public key the institution seals credentials with (P-256, compressed, 33 bytes).
///         Verifiers take it from the chain, so they do not have to trust the issuer's server.
struct SealKey {
    bytes publicKey;
    uint64 addedAt; // 0 when the key does not exist
    uint64 revokedAt; // 0 while the key is valid
}

interface IInstitutionRegistry {
    event InstitutionRegistered(
        uint256 indexed institutionId,
        string name,
        string metadataCid,
        address indexed admin
    );
    event InstitutionApproved(uint256 indexed institutionId, address indexed by);
    event InstitutionSuspended(uint256 indexed institutionId, address indexed by);
    event InstitutionReinstated(uint256 indexed institutionId, address indexed by);
    event InstitutionClosed(uint256 indexed institutionId, address indexed by);
    event IssuerAuthorized(uint256 indexed institutionId, address indexed issuer, address indexed by);
    event IssuerRevoked(uint256 indexed institutionId, address indexed issuer, address indexed by);
    event InstitutionAdminTransferred(
        uint256 indexed institutionId,
        address indexed previousAdmin,
        address indexed newAdmin
    );

    event InstitutionDidSet(uint256 indexed institutionId, string did);
    event SealKeyAdded(uint256 indexed institutionId, string keyId, bytes publicKey);
    event SealKeyRevoked(uint256 indexed institutionId, string keyId);
    event VerifierAuthorized(address indexed verifier, address indexed by);
    event VerifierRevoked(address indexed verifier, address indexed by);

    function registerInstitution(
        string calldata name,
        string calldata metadataCid,
        address admin
    ) external returns (uint256 institutionId);

    function approveInstitution(uint256 institutionId) external;

    function suspendInstitution(uint256 institutionId) external;

    function reinstateInstitution(uint256 institutionId) external;

    function closeInstitution(uint256 institutionId) external;

    function authorizeIssuer(uint256 institutionId, address issuer) external;

    function revokeIssuer(uint256 institutionId, address issuer) external;

    function transferInstitutionAdmin(uint256 institutionId, address newAdmin) external;

    /// @notice True only when `issuer` is authorized AND its institution is Approved.
    function isAuthorizedIssuer(address issuer) external view returns (bool);

    function getIssuerInstitution(address issuer) external view returns (uint256 institutionId);

    function getInstitution(uint256 institutionId) external view returns (Institution memory);

    // DID and seal keys

    function setInstitutionDid(uint256 institutionId, string calldata did) external;

    /// @return The institution id registered for `did`, or 0.
    function idOfDid(string calldata did) external view returns (uint256);

    function getInstitutionDid(uint256 institutionId) external view returns (string memory);

    function addSealKey(uint256 institutionId, string calldata keyId, bytes calldata publicKey) external;

    function revokeSealKey(uint256 institutionId, string calldata keyId) external;

    /// @return The seal key, with addedAt == 0 when the institution has no key with that id.
    function getSealKey(uint256 institutionId, string calldata keyId) external view returns (SealKey memory);

    /// @return The issuer's institution id while isAuthorizedIssuer(issuer) is true, otherwise 0.
    function activeInstitutionOf(address issuer) external view returns (uint256);

    // Verifier organisations (may write to VerificationLog)

    function authorizeVerifier(address verifier) external;

    function revokeVerifier(address verifier) external;

    function isVerifier(address account) external view returns (bool);
}
