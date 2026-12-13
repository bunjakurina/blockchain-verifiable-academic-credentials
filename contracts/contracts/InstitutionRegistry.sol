// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

/// @title InstitutionRegistry
/// @notice The consortium's list of institutions that may issue diplomas: each one's DID, name,
/// status and the accounts that sign its transactions. Governors (for example MASHTI and AKA)
/// maintain it; verifiers read it to learn which institution stands behind an issuer account.
contract InstitutionRegistry is AccessControl {
    bytes32 public constant GOVERNOR_ROLE = keccak256("GOVERNOR_ROLE");

    struct Institution {
        string did;
        string name;
        bool active;
        uint64 registeredAt;
    }

    /// @notice A public key the institution seals credentials with (the `verificationMethod`
    /// `<did>#<keyId>` of a credential's proof). Verifiers take the key from here, so they
    /// do not have to trust the issuer's web server.
    struct SealKey {
        bytes publicKey; // compressed P-256 point, 33 bytes
        uint64 addedAt;
        uint64 revokedAt; // 0 while valid; credentials anchored after this time are rejected
    }

    uint32 public institutionCount;
    mapping(uint32 => Institution) private _institutions;
    mapping(address => uint32) private _issuerInstitution;
    mapping(bytes32 => uint32) private _idByDid;
    mapping(uint32 => mapping(bytes32 => SealKey)) private _sealKeys;

    event InstitutionAdded(uint32 indexed id, string did, string name);
    event InstitutionStatusChanged(uint32 indexed id, bool active);
    event IssuerAdded(uint32 indexed id, address indexed issuer);
    event IssuerRemoved(uint32 indexed id, address indexed issuer);
    event SealKeyAdded(uint32 indexed id, string keyId, bytes publicKey);
    event SealKeyRevoked(uint32 indexed id, string keyId);

    error EmptyValue();
    error UnknownInstitution(uint32 id);
    error DidAlreadyRegistered(string did);
    error IssuerAlreadyAssigned(address issuer, uint32 id);
    error NotAnIssuer(address issuer);
    error InvalidPublicKey();
    error SealKeyExists(uint32 id, string keyId);
    error UnknownSealKey(uint32 id, string keyId);

    constructor(address admin) {
        if (admin == address(0)) revert EmptyValue();
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(GOVERNOR_ROLE, admin);
    }

    /// @notice Registers an institution, active from the start. DIDs are unique.
    function addInstitution(string calldata did, string calldata name)
        external
        onlyRole(GOVERNOR_ROLE)
        returns (uint32 id)
    {
        if (bytes(did).length == 0 || bytes(name).length == 0) revert EmptyValue();
        bytes32 key = keccak256(bytes(did));
        if (_idByDid[key] != 0) revert DidAlreadyRegistered(did);
        id = ++institutionCount;
        _institutions[id] = Institution(did, name, true, uint64(block.timestamp));
        _idByDid[key] = id;
        emit InstitutionAdded(id, did, name);
    }

    /// @notice Suspends or reinstates an institution. A suspended one can neither issue nor revoke.
    function setInstitutionActive(uint32 id, bool active) external onlyRole(GOVERNOR_ROLE) {
        _requireExists(id);
        _institutions[id].active = active;
        emit InstitutionStatusChanged(id, active);
    }

    /// @notice Lets an account sign for an institution. One account serves one institution.
    function addIssuer(uint32 id, address issuer) external onlyRole(GOVERNOR_ROLE) {
        _requireExists(id);
        if (issuer == address(0)) revert EmptyValue();
        uint32 current = _issuerInstitution[issuer];
        if (current != 0) revert IssuerAlreadyAssigned(issuer, current);
        _issuerInstitution[issuer] = id;
        emit IssuerAdded(id, issuer);
    }

    /// @notice Removes an issuer account, for example after a key rotation. Its past records stay valid.
    function removeIssuer(address issuer) external onlyRole(GOVERNOR_ROLE) {
        uint32 id = _issuerInstitution[issuer];
        if (id == 0) revert NotAnIssuer(issuer);
        delete _issuerInstitution[issuer];
        emit IssuerRemoved(id, issuer);
    }

    /// @notice Registers a seal key for an institution, after the consortium has checked it.
    function addSealKey(uint32 id, string calldata keyId, bytes calldata publicKey)
        external
        onlyRole(GOVERNOR_ROLE)
    {
        _requireExists(id);
        if (bytes(keyId).length == 0) revert EmptyValue();
        if (publicKey.length != 33 || (publicKey[0] != 0x02 && publicKey[0] != 0x03)) revert InvalidPublicKey();
        SealKey storage k = _sealKeys[id][keccak256(bytes(keyId))];
        if (k.addedAt != 0) revert SealKeyExists(id, keyId);
        k.publicKey = publicKey;
        k.addedAt = uint64(block.timestamp);
        emit SealKeyAdded(id, keyId, publicKey);
    }

    /// @notice Retires a seal key (rotation or compromise). Credentials anchored before now stay valid.
    function revokeSealKey(uint32 id, string calldata keyId) external onlyRole(GOVERNOR_ROLE) {
        SealKey storage k = _sealKeys[id][keccak256(bytes(keyId))];
        if (k.addedAt == 0) revert UnknownSealKey(id, keyId);
        if (k.revokedAt == 0) {
            k.revokedAt = uint64(block.timestamp);
            emit SealKeyRevoked(id, keyId);
        }
    }

    /// @return The seal key, with `addedAt == 0` when the institution has no key with that id.
    function getSealKey(uint32 id, string calldata keyId) external view returns (SealKey memory) {
        return _sealKeys[id][keccak256(bytes(keyId))];
    }

    /// @return The institution the account signs for, or 0.
    function institutionOf(address issuer) external view returns (uint32) {
        return _issuerInstitution[issuer];
    }

    /// @return The institution the account signs for if that institution is active, otherwise 0.
    function activeInstitutionOf(address issuer) external view returns (uint32) {
        uint32 id = _issuerInstitution[issuer];
        return (id != 0 && _institutions[id].active) ? id : 0;
    }

    /// @return The id registered for a DID, or 0.
    function idOfDid(string calldata did) external view returns (uint32) {
        return _idByDid[keccak256(bytes(did))];
    }

    function getInstitution(uint32 id) external view returns (Institution memory) {
        _requireExists(id);
        return _institutions[id];
    }

    function _requireExists(uint32 id) private view {
        if (id == 0 || id > institutionCount) revert UnknownInstitution(id);
    }
}
