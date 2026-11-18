// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {IInstitutionRegistry, Institution} from "./IInstitutionRegistry.sol";

/// @title InstitutionRegistry (skeleton)
/// @notice Every state-changing function reverts with "not implemented"; views return zero values.
contract InstitutionRegistry is IInstitutionRegistry, AccessControl {
    constructor() {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
    }

    function registerInstitution(
        string calldata /* name */,
        string calldata /* metadataCid */,
        address /* admin */
    ) external override returns (uint256) {
        revert("not implemented");
    }

    function approveInstitution(uint256 /* institutionId */) external override {
        revert("not implemented");
    }

    function suspendInstitution(uint256 /* institutionId */) external override {
        revert("not implemented");
    }

    function reinstateInstitution(uint256 /* institutionId */) external override {
        revert("not implemented");
    }

    function closeInstitution(uint256 /* institutionId */) external override {
        revert("not implemented");
    }

    function authorizeIssuer(uint256 /* institutionId */, address /* issuer */) external override {
        revert("not implemented");
    }

    function revokeIssuer(uint256 /* institutionId */, address /* issuer */) external override {
        revert("not implemented");
    }

    function transferInstitutionAdmin(uint256 /* institutionId */, address /* newAdmin */) external override {
        revert("not implemented");
    }

    function isAuthorizedIssuer(address /* issuer */) external view override returns (bool) {
        return false;
    }

    function getIssuerInstitution(address /* issuer */) external view override returns (uint256) {
        return 0;
    }

    function getInstitution(uint256 /* institutionId */) external view override returns (Institution memory inst) {
        return inst;
    }
}
