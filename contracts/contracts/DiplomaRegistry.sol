// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IInstitutionRegistry {
    function activeInstitutionOf(address issuer) external view returns (uint32);
}

/// @title DiplomaRegistry
/// @notice One record per sealed diploma credential, keyed by the SHA-256 of its JCS form.
/// It holds no personal data: only the digest, the institution and account that issued it,
/// when, and whether it was revoked. Reading a record is free and needs no account.
contract DiplomaRegistry {
    enum Status {
        None,
        Active,
        Revoked
    }

    struct Record {
        uint32 institutionId;
        address issuer;
        uint64 issuedAt;
        Status status;
        uint64 revokedAt;
        bytes32 reason;
        bytes32 replacedBy;
    }

    IInstitutionRegistry public immutable institutions;
    uint256 public totalIssued;
    uint256 public totalRevoked;
    mapping(bytes32 => Record) private _records;

    event DiplomaIssued(bytes32 indexed digest, uint32 indexed institutionId, address indexed issuer);
    event DiplomaRevoked(bytes32 indexed digest, uint32 indexed institutionId, bytes32 reason, bytes32 replacedBy);

    error NotAnActiveIssuer(address account);
    error EmptyDigest();
    error AlreadyRecorded(bytes32 digest);
    error UnknownDiploma(bytes32 digest);
    error AlreadyRevoked(bytes32 digest);
    error WrongInstitution(bytes32 digest, uint32 institutionId);

    constructor(address institutionRegistry) {
        if (institutionRegistry == address(0)) revert NotAnActiveIssuer(address(0));
        institutions = IInstitutionRegistry(institutionRegistry);
    }

    /// @notice Records a newly sealed diploma for the caller's institution.
    function issue(bytes32 digest) external {
        _issue(digest, _callerInstitution());
    }

    /// @notice Records several diplomas in one transaction, for example a whole graduation day.
    function issueBatch(bytes32[] calldata digests) external {
        uint32 institutionId = _callerInstitution();
        for (uint256 i = 0; i < digests.length; i++) {
            _issue(digests[i], institutionId);
        }
    }

    /// @notice Revokes a diploma. Any active issuer account of the same institution may do it,
    /// so a rotated key does not lock old diplomas. `replacedBy` names a corrected diploma, if any.
    function revoke(bytes32 digest, bytes32 reason, bytes32 replacedBy) external {
        uint32 institutionId = _callerInstitution();
        Record storage r = _records[digest];
        if (r.status == Status.None) revert UnknownDiploma(digest);
        if (r.status == Status.Revoked) revert AlreadyRevoked(digest);
        if (r.institutionId != institutionId) revert WrongInstitution(digest, institutionId);
        r.status = Status.Revoked;
        r.revokedAt = uint64(block.timestamp);
        r.reason = reason;
        r.replacedBy = replacedBy;
        totalRevoked++;
        emit DiplomaRevoked(digest, institutionId, reason, replacedBy);
    }

    /// @notice The record for a digest. `status` is None when the digest was never issued.
    function getRecord(bytes32 digest) external view returns (Record memory) {
        return _records[digest];
    }

    function _issue(bytes32 digest, uint32 institutionId) private {
        if (digest == bytes32(0)) revert EmptyDigest();
        if (_records[digest].status != Status.None) revert AlreadyRecorded(digest);
        _records[digest] = Record({
            institutionId: institutionId,
            issuer: msg.sender,
            issuedAt: uint64(block.timestamp),
            status: Status.Active,
            revokedAt: 0,
            reason: bytes32(0),
            replacedBy: bytes32(0)
        });
        totalIssued++;
        emit DiplomaIssued(digest, institutionId, msg.sender);
    }

    function _callerInstitution() private view returns (uint32 institutionId) {
        institutionId = institutions.activeInstitutionOf(msg.sender);
        if (institutionId == 0) revert NotAnActiveIssuer(msg.sender);
    }
}
