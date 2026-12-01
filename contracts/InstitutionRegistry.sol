// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {IInstitutionRegistry, Institution, InstitutionStatus} from "./IInstitutionRegistry.sol";

/// @title InstitutionRegistry
/// @notice Registers academic institutions, moves them through their status lifecycle
///         and tracks which issuer addresses may act on their behalf.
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

    /// @dev Number of registered institutions. Ids run from 1 to this value.
    uint256 private _institutionCount;

    mapping(uint256 => Institution) private _institutions;

    /// @dev issuer => institutionId. 0 means the issuer is not assigned to any institution.
    ///      The record survives suspension and closure; only revokeIssuer clears it.
    mapping(address => uint256) private _issuerInstitution;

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
    // Views
    // ---------------------------------------------------------------------

    /// @inheritdoc IInstitutionRegistry
    function isAuthorizedIssuer(address issuer) external view override returns (bool) {
        uint256 institutionId = _issuerInstitution[issuer];
        if (institutionId == 0) return false;
        return _institutions[institutionId].status == InstitutionStatus.Approved;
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
