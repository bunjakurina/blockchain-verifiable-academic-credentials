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
}
