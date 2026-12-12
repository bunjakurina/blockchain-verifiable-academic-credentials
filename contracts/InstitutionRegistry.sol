// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {IInstitutionRegistry, Institution, InstitutionStatus, SealKey} from "./IInstitutionRegistry.sol";

/// @title InstitutionRegistry
/// @notice Registers academic institutions, moves them through their status lifecycle
///         tracks which issuer addresses may act on their behalf, publishes each institution's DID
///         and seal keys, and keeps the list of verifier organisations.
/// @dev The platform admin is any holder of DEFAULT_ADMIN_ROLE (the deployer by default).
///      Lifecycle: Pending -> Approved <-> Suspended, and any non-Closed state -> Closed (terminal).
contract InstitutionRegistry is IInstitutionRegistry, AccessControl {
    error EmptyName();
    error ZeroAddress();
    error UnknownInstitution(uint256 institutionId);
    error UnknownIssuer(address issuer);
    error InvalidStatus(uint256 institutionId, InstitutionStatus current);
    error NotInstitutionAdmin(uint256 institutionId, address caller);
    error NotPlatformOrInstitutionAdmin(uint256 institutionId, address caller);
    error IssuerAlreadyAssigned(address issuer, uint256 institutionId);
    error IssuerNotInInstitution(address issuer, uint256 institutionId);
    error EmptyValue();
    error DidAlreadyRegistered(string did);
    error InvalidPublicKey();
    error SealKeyExists(uint256 institutionId, string keyId);
    error UnknownSealKey(uint256 institutionId, string keyId);
    error VerifierAlreadyAuthorized(address verifier);
    error NotAVerifier(address account);

    /// @dev Number of registered institutions. Ids run from 1 to this value.
    uint256 private _institutionCount;

    mapping(uint256 => Institution) private _institutions;

    /// @dev issuer => institutionId. 0 means the issuer is not assigned to any institution.
    ///      The record survives suspension and closure; only revokeIssuer clears it.
    mapping(address => uint256) private _issuerInstitution;

    /// @dev institutionId => DID, and keccak256(DID) => institutionId (0 = unknown).
    mapping(uint256 => string) private _didOf;
    mapping(bytes32 => uint256) private _idByDid;

    /// @dev institutionId => keccak256(keyId) => seal key.
    mapping(uint256 => mapping(bytes32 => SealKey)) private _sealKeys;

    mapping(address => bool) private _verifiers;

    constructor() {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
    }

    // ---------------------------------------------------------------------
    // Institution lifecycle (platform admin)
    // ---------------------------------------------------------------------

    function registerInstitution(
        string calldata name,
        string calldata metadataCid,
        address admin
    ) external override onlyRole(DEFAULT_ADMIN_ROLE) returns (uint256 institutionId) {
        if (bytes(name).length == 0) revert EmptyName();
        if (admin == address(0)) revert ZeroAddress();

        institutionId = ++_institutionCount;
        _institutions[institutionId] = Institution({
            id: institutionId,
            name: name,
            metadataCid: metadataCid,
            admin: admin,
            status: InstitutionStatus.Pending,
            registeredAt: uint64(block.timestamp)
        });

        emit InstitutionRegistered(institutionId, name, metadataCid, admin);
    }

    function approveInstitution(uint256 institutionId) external override onlyRole(DEFAULT_ADMIN_ROLE) {
        _transition(institutionId, InstitutionStatus.Pending, InstitutionStatus.Approved);
        emit InstitutionApproved(institutionId, msg.sender);
    }

    function suspendInstitution(uint256 institutionId) external override onlyRole(DEFAULT_ADMIN_ROLE) {
        _transition(institutionId, InstitutionStatus.Approved, InstitutionStatus.Suspended);
        emit InstitutionSuspended(institutionId, msg.sender);
    }

    function reinstateInstitution(uint256 institutionId) external override onlyRole(DEFAULT_ADMIN_ROLE) {
        _transition(institutionId, InstitutionStatus.Suspended, InstitutionStatus.Approved);
        emit InstitutionReinstated(institutionId, msg.sender);
    }

    function closeInstitution(uint256 institutionId) external override onlyRole(DEFAULT_ADMIN_ROLE) {
        Institution storage inst = _getExisting(institutionId);
        InstitutionStatus current = inst.status;
        if (
            current != InstitutionStatus.Pending &&
            current != InstitutionStatus.Approved &&
            current != InstitutionStatus.Suspended
        ) {
            revert InvalidStatus(institutionId, current);
        }
        inst.status = InstitutionStatus.Closed;
        emit InstitutionClosed(institutionId, msg.sender);
    }

    // ---------------------------------------------------------------------
    // Issuers (platform admin or institution admin)
    // ---------------------------------------------------------------------

    function authorizeIssuer(uint256 institutionId, address issuer) external override {
        Institution storage inst = _getExisting(institutionId);
        _requirePlatformOrInstitutionAdmin(inst);
        if (inst.status != InstitutionStatus.Approved) revert InvalidStatus(institutionId, inst.status);
        if (issuer == address(0)) revert ZeroAddress();

        uint256 assigned = _issuerInstitution[issuer];
        if (assigned != 0) revert IssuerAlreadyAssigned(issuer, assigned);

        _issuerInstitution[issuer] = institutionId;
        emit IssuerAuthorized(institutionId, issuer, msg.sender);
    }

    function revokeIssuer(uint256 institutionId, address issuer) external override {
        Institution storage inst = _getExisting(institutionId);
        _requirePlatformOrInstitutionAdmin(inst);
        if (_issuerInstitution[issuer] != institutionId) revert IssuerNotInInstitution(issuer, institutionId);

        delete _issuerInstitution[issuer];
        emit IssuerRevoked(institutionId, issuer, msg.sender);
    }

    // ---------------------------------------------------------------------
    // Institution admin
    // ---------------------------------------------------------------------

    function transferInstitutionAdmin(uint256 institutionId, address newAdmin) external override {
        Institution storage inst = _getExisting(institutionId);
        if (msg.sender != inst.admin) revert NotInstitutionAdmin(institutionId, msg.sender);
        if (newAdmin == address(0)) revert ZeroAddress();

        address previousAdmin = inst.admin;
        inst.admin = newAdmin;
        emit InstitutionAdminTransferred(institutionId, previousAdmin, newAdmin);
    }

    // ---------------------------------------------------------------------
    // DID and seal keys (platform admin)
    // ---------------------------------------------------------------------

    function setInstitutionDid(uint256 institutionId, string calldata did)
        external
        override
        onlyRole(DEFAULT_ADMIN_ROLE)
    {
        _getExisting(institutionId);
        if (bytes(did).length == 0) revert EmptyValue();
        bytes32 key = keccak256(bytes(did));
        if (_idByDid[key] != 0) revert DidAlreadyRegistered(did);

        string memory previous = _didOf[institutionId];
        if (bytes(previous).length != 0) delete _idByDid[keccak256(bytes(previous))];

        _didOf[institutionId] = did;
        _idByDid[key] = institutionId;
        emit InstitutionDidSet(institutionId, did);
    }

    function addSealKey(uint256 institutionId, string calldata keyId, bytes calldata publicKey)
        external
        override
        onlyRole(DEFAULT_ADMIN_ROLE)
    {
        Institution storage inst = _getExisting(institutionId);
        if (inst.status != InstitutionStatus.Approved) revert InvalidStatus(institutionId, inst.status);
        if (bytes(keyId).length == 0) revert EmptyValue();
        if (publicKey.length != 33 || (publicKey[0] != 0x02 && publicKey[0] != 0x03)) revert InvalidPublicKey();

        SealKey storage k = _sealKeys[institutionId][keccak256(bytes(keyId))];
        if (k.addedAt != 0) revert SealKeyExists(institutionId, keyId);

        k.publicKey = publicKey;
        k.addedAt = uint64(block.timestamp);
        emit SealKeyAdded(institutionId, keyId, publicKey);
    }

    /// @notice Retires a seal key (rotation or compromise). The key stays readable with revokedAt set,
    ///         so credentials anchored before that time can still be checked.
    function revokeSealKey(uint256 institutionId, string calldata keyId)
        external
        override
        onlyRole(DEFAULT_ADMIN_ROLE)
    {
        SealKey storage k = _sealKeys[institutionId][keccak256(bytes(keyId))];
        if (k.addedAt == 0) revert UnknownSealKey(institutionId, keyId);
        if (k.revokedAt == 0) {
            k.revokedAt = uint64(block.timestamp);
            emit SealKeyRevoked(institutionId, keyId);
        }
    }

    // ---------------------------------------------------------------------
    // Verifier organisations (platform admin)
    // ---------------------------------------------------------------------

    function authorizeVerifier(address verifier) external override onlyRole(DEFAULT_ADMIN_ROLE) {
        if (verifier == address(0)) revert ZeroAddress();
        if (_verifiers[verifier]) revert VerifierAlreadyAuthorized(verifier);
        _verifiers[verifier] = true;
        emit VerifierAuthorized(verifier, msg.sender);
    }

    function revokeVerifier(address verifier) external override onlyRole(DEFAULT_ADMIN_ROLE) {
        if (!_verifiers[verifier]) revert NotAVerifier(verifier);
        delete _verifiers[verifier];
        emit VerifierRevoked(verifier, msg.sender);
    }

    // ---------------------------------------------------------------------
    // Views
    // ---------------------------------------------------------------------

    /// @inheritdoc IInstitutionRegistry
    function isAuthorizedIssuer(address issuer) external view override returns (bool) {
        uint256 institutionId = _issuerInstitution[issuer];
        if (institutionId == 0) return false;
        return _institutions[institutionId].status == InstitutionStatus.Approved;
    }

    /// @inheritdoc IInstitutionRegistry
    function activeInstitutionOf(address issuer) external view override returns (uint256) {
        uint256 institutionId = _issuerInstitution[issuer];
        if (institutionId == 0 || _institutions[institutionId].status != InstitutionStatus.Approved) return 0;
        return institutionId;
    }

    /// @inheritdoc IInstitutionRegistry
    function idOfDid(string calldata did) external view override returns (uint256) {
        return _idByDid[keccak256(bytes(did))];
    }

    /// @notice Returns the DID of an institution, or an empty string if none is set. Reverts on an unknown id.
    function getInstitutionDid(uint256 institutionId) external view override returns (string memory) {
        _getExisting(institutionId);
        return _didOf[institutionId];
    }

    /// @inheritdoc IInstitutionRegistry
    function getSealKey(uint256 institutionId, string calldata keyId)
        external
        view
        override
        returns (SealKey memory)
    {
        return _sealKeys[institutionId][keccak256(bytes(keyId))];
    }

    function isVerifier(address account) external view override returns (bool) {
        return _verifiers[account];
    }

    /// @notice Returns the institution `issuer` is assigned to. Reverts if the issuer is not assigned.
    /// @dev Still returns the id while the institution is Suspended or Closed.
    function getIssuerInstitution(address issuer) external view override returns (uint256) {
        uint256 institutionId = _issuerInstitution[issuer];
        if (institutionId == 0) revert UnknownIssuer(issuer);
        return institutionId;
    }

    /// @notice Returns the institution record. Reverts on an unknown id.
    function getInstitution(uint256 institutionId) external view override returns (Institution memory) {
        return _getExisting(institutionId);
    }

    // ---------------------------------------------------------------------
    // Internal helpers
    // ---------------------------------------------------------------------

    function _getExisting(uint256 institutionId) private view returns (Institution storage inst) {
        if (institutionId == 0 || institutionId > _institutionCount) revert UnknownInstitution(institutionId);
        inst = _institutions[institutionId];
    }

    function _transition(uint256 institutionId, InstitutionStatus from, InstitutionStatus to) private {
        Institution storage inst = _getExisting(institutionId);
        if (inst.status != from) revert InvalidStatus(institutionId, inst.status);
        inst.status = to;
    }

    function _requirePlatformOrInstitutionAdmin(Institution storage inst) private view {
        if (msg.sender != inst.admin && !hasRole(DEFAULT_ADMIN_ROLE, msg.sender)) {
            revert NotPlatformOrInstitutionAdmin(inst.id, msg.sender);
        }
    }
}
