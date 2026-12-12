// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IInstitutionRegistry, Institution, InstitutionStatus} from "./IInstitutionRegistry.sol";
import {CredentialRegistry, CredentialStatus} from "./CredentialRegistry.sol";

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

/// @title VerificationLog
/// @notice Registered verifier organisations (for example an employer) record each check of a
///         credential here. Public verification stays free and read-only: anyone can call
///         previewVerification, which gives the same decision without storing anything.
/// @dev Decision order: unknown id (revert), empty hash (revert), Revoked, Expired, Suspended,
///      InstitutionInactive, HashMismatch, Valid. Failed checks are stored too.
contract VerificationLog {
    uint256 public constant MAX_PAGE = 50;

    CredentialRegistry public immutable credentialRegistry;
    IInstitutionRegistry public immutable institutionRegistry;

    mapping(uint256 credentialId => Verification[]) private _verifications;

    event CredentialVerified(
        uint256 indexed credentialId,
        address indexed verifier,
        bytes32 docHash,
        VerificationResult result
    );

    error UnknownCredential(uint256 credentialId);
    error EmptyHash();
    error NotVerifier(address account);
    error NoVerifications(uint256 credentialId);
    error InvalidLimit(uint256 limit);

    constructor(address credentialRegistry_, address institutionRegistry_) {
        if (credentialRegistry_ == address(0) || institutionRegistry_ == address(0)) {
            revert("zero address");
        }
        credentialRegistry = CredentialRegistry(credentialRegistry_);
        institutionRegistry = IInstitutionRegistry(institutionRegistry_);
    }

    /// @notice The decision verifyCredential would store, without storing it. Free for anyone.
    function previewVerification(uint256 credentialId, bytes32 docHash) external view returns (VerificationResult) {
        return _decide(credentialId, docHash);
    }

    /// @notice Checks a credential against a document hash and stores the attempt, also when it fails.
    /// @dev Only accounts that InstitutionRegistry lists as verifiers may write here.
    function verifyCredential(uint256 credentialId, bytes32 docHash) external returns (VerificationResult) {
        if (!institutionRegistry.isVerifier(msg.sender)) revert NotVerifier(msg.sender);

        VerificationResult result = _decide(credentialId, docHash);
        _verifications[credentialId].push(
            Verification({
                credentialId: credentialId,
                verifier: msg.sender,
                docHash: docHash,
                result: result,
                verifiedAt: uint64(block.timestamp)
            })
        );
        emit CredentialVerified(credentialId, msg.sender, docHash, result);
        return result;
    }

    function getVerificationCount(uint256 credentialId) external view returns (uint256 count) {
        return _verifications[credentialId].length;
    }

    function getVerifications(uint256 credentialId) external view returns (Verification[] memory verifications) {
        return _verifications[credentialId];
    }

    function getLatestVerification(uint256 credentialId) external view returns (Verification memory) {
        Verification[] storage all = _verifications[credentialId];
        if (all.length == 0) revert NoVerifications(credentialId);
        return all[all.length - 1];
    }

    /// @notice A page of the history, oldest first. Returns fewer items at the end, none past it.
    function listVerifications(uint256 credentialId, uint256 offset, uint256 limit)
        external
        view
        returns (Verification[] memory page)
    {
        if (limit == 0 || limit > MAX_PAGE) revert InvalidLimit(limit);
        Verification[] storage all = _verifications[credentialId];
        if (offset >= all.length) return new Verification[](0);

        uint256 end = offset + limit > all.length ? all.length : offset + limit;
        page = new Verification[](end - offset);
        for (uint256 i = offset; i < end; i++) {
            page[i - offset] = all[i];
        }
    }

    function _decide(uint256 credentialId, bytes32 docHash) private view returns (VerificationResult) {
        CredentialStatus status = credentialRegistry.computeStatus(credentialId);
        if (status == CredentialStatus.None) revert UnknownCredential(credentialId);
        if (docHash == bytes32(0)) revert EmptyHash();

        if (status == CredentialStatus.Revoked) return VerificationResult.Revoked;
        if (status == CredentialStatus.Expired) return VerificationResult.Expired;
        if (status == CredentialStatus.Suspended) return VerificationResult.Suspended;

        (uint256 institutionId, ) = credentialRegistry.getCredentialInstitution(credentialId);
        Institution memory institution = institutionRegistry.getInstitution(institutionId);
        if (institution.status != InstitutionStatus.Approved) return VerificationResult.InstitutionInactive;

        if (docHash != credentialRegistry.getDocumentHash(credentialId)) return VerificationResult.HashMismatch;
        return VerificationResult.Valid;
    }
}
