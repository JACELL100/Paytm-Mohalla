// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";

/// @title DeliveryLedger
/// @notice Tamper-proof delivery receipts for Mohalla pools, plus an operator-attested identity registry.
///         - The operator (Paytm) attests which wallet belongs to which Mohalla shop
///           (wallet -> merchantId + shop name). No phone numbers or personal names are stored.
///         - A distributor signs an `IssueVoucher` for one shop's delivery; the voucher hash commits to every
///           field (pool, shop, distributor, cases, amount, expiry, salt), so a QR can't be altered or re-targeted.
///         - The shop signs a `DeliveryDecision` (received / partial / not received). The event names the shop
///           through the identity registry, so the decision is attributable, not anonymous.
///         The operator relays everything and pays gas; it can't forge either party's signature.
contract DeliveryLedger is AccessControl, EIP712 {
    bytes32 public constant OPERATOR_ROLE = keccak256("OPERATOR_ROLE");
    bytes32 public constant ISSUE_TYPEHASH = keccak256(
        "IssueVoucher(bytes32 voucherHash,bytes32 poolId,address merchant,uint32 cases,uint64 expiresAt,uint256 nonce)"
    );
    bytes32 public constant DECISION_TYPEHASH = keccak256(
        "DeliveryDecision(bytes32 voucherHash,uint8 decision,uint32 casesReceived,bytes32 noteHash,uint256 nonce)"
    );
    bytes32 public constant CANCEL_TYPEHASH = keccak256("CancelVoucher(bytes32 voucherHash,uint256 nonce)");
    uint256 public constant MAX_SHOP_NAME_BYTES = 160;

    enum Status {
        None,
        Issued,
        Decided,
        Cancelled
    }

    enum Decision {
        None,
        Received,
        Partial,
        NotReceived
    }

    struct Identity {
        bytes32 merchantId; // Mohalla merchant id (uuid bytes, right-padded)
        string shopName;
        uint64 attestedAt;
    }

    struct VoucherInput {
        bytes32 voucherId;
        bytes32 poolId;
        address merchant;
        address distributor;
        uint32 cases;
        uint256 amount; // paise (tINR base units)
        uint64 expiresAt;
        bytes32 salt;
    }

    struct Voucher {
        address distributor;
        address merchant;
        bytes32 poolId;
        uint32 cases;
        uint32 casesReceived;
        uint64 issuedAt;
        uint64 expiresAt;
        uint64 decidedAt;
        Status status;
        Decision decision;
        uint256 amount;
        bytes32 noteHash;
    }

    mapping(address => Identity) private _identities;
    mapping(bytes32 => address) public walletOfMerchantId;
    mapping(bytes32 => Voucher) private _vouchers;
    mapping(address => uint256) public nonces;

    event IdentityRegistered(address indexed wallet, bytes32 indexed merchantId, string shopName, uint64 attestedAt);
    event VoucherIssued(
        bytes32 indexed voucherHash,
        bytes32 indexed poolId,
        address indexed merchant,
        address distributor,
        uint32 cases,
        uint256 amount,
        uint64 expiresAt
    );
    event DeliveryDecided(
        bytes32 indexed voucherHash,
        bytes32 indexed poolId,
        address indexed merchant,
        address distributor,
        Decision decision,
        uint32 casesReceived,
        bytes32 merchantId,
        string shopName
    );
    event VoucherCancelled(bytes32 indexed voucherHash, bytes32 indexed poolId, address indexed distributor);

    error BadParams();
    error IdentityTaken();
    error NotRegistered();
    error HashMismatch();
    error VoucherExists();
    error UnknownVoucher();
    error NotIssued();
    error Expired();
    error BadDecision();
    error BadSignature();

    constructor(address admin, address operator) EIP712("MohallaDelivery", "1") {
        if (admin == address(0) || operator == address(0)) revert BadParams();
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(OPERATOR_ROLE, operator);
    }

    // ---------------------------------------------------------------- identity registry (operator-attested)

    /// @notice Attest that `wallet` belongs to Mohalla shop `merchantId` named `shopName`.
    ///         Re-registering the same wallet updates the shop name; a merchant id can't move to another wallet
    ///         and a wallet can't switch to another merchant id.
    function registerIdentity(address wallet, bytes32 merchantId, string calldata shopName)
        external
        onlyRole(OPERATOR_ROLE)
    {
        uint256 len = bytes(shopName).length;
        if (wallet == address(0) || merchantId == bytes32(0) || len == 0 || len > MAX_SHOP_NAME_BYTES) {
            revert BadParams();
        }
        address owner = walletOfMerchantId[merchantId];
        bytes32 current = _identities[wallet].merchantId;
        if ((owner != address(0) && owner != wallet) || (current != bytes32(0) && current != merchantId)) {
            revert IdentityTaken();
        }
        walletOfMerchantId[merchantId] = wallet;
        uint64 at = uint64(block.timestamp);
        _identities[wallet] = Identity(merchantId, shopName, at);
        emit IdentityRegistered(wallet, merchantId, shopName, at);
    }

    // ---------------------------------------------------------------- vouchers (relayed)

    /// @notice Record a delivery voucher raised (and signed) by the distributor.
    function issueVoucher(VoucherInput calldata v, bytes32 voucherHash, bytes calldata distributorSig)
        external
        onlyRole(OPERATOR_ROLE)
    {
        if (hashVoucher(v) != voucherHash) revert HashMismatch();
        if (v.merchant == address(0) || v.distributor == address(0) || v.cases == 0 || v.poolId == bytes32(0)) {
            revert BadParams();
        }
        if (v.expiresAt <= block.timestamp) revert Expired();
        if (_identities[v.merchant].merchantId == bytes32(0)) revert NotRegistered();
        if (_vouchers[voucherHash].status != Status.None) revert VoucherExists();

        uint256 nonce = nonces[v.distributor]++;
        bytes32 digest = _hashTypedDataV4(
            keccak256(abi.encode(ISSUE_TYPEHASH, voucherHash, v.poolId, v.merchant, v.cases, v.expiresAt, nonce))
        );
        if (!SignatureChecker.isValidSignatureNow(v.distributor, digest, distributorSig)) revert BadSignature();

        _vouchers[voucherHash] = Voucher({
            distributor: v.distributor,
            merchant: v.merchant,
            poolId: v.poolId,
            cases: v.cases,
            casesReceived: 0,
            issuedAt: uint64(block.timestamp),
            expiresAt: v.expiresAt,
            decidedAt: 0,
            status: Status.Issued,
            decision: Decision.None,
            amount: v.amount,
            noteHash: bytes32(0)
        });
        emit VoucherIssued(voucherHash, v.poolId, v.merchant, v.distributor, v.cases, v.amount, v.expiresAt);
    }

    /// @notice Record the shop owner's decision. Single use; only before expiry; signed by the voucher's shop.
    ///         received: casesReceived == cases. partial: 0 < casesReceived < cases. not received: casesReceived == 0.
    function recordDecision(
        bytes32 voucherHash,
        Decision decision,
        uint32 casesReceived,
        bytes32 noteHash,
        bytes calldata merchantSig
    ) external onlyRole(OPERATOR_ROLE) {
        Voucher storage v = _vouchers[voucherHash];
        if (v.status == Status.None) revert UnknownVoucher();
        if (v.status != Status.Issued) revert NotIssued();
        if (block.timestamp > v.expiresAt) revert Expired();
        if (decision == Decision.Received) {
            if (casesReceived != v.cases) revert BadDecision();
        } else if (decision == Decision.Partial) {
            if (casesReceived == 0 || casesReceived >= v.cases) revert BadDecision();
        } else if (decision == Decision.NotReceived) {
            if (casesReceived != 0) revert BadDecision();
        } else {
            revert BadDecision();
        }
        Identity storage id = _identities[v.merchant];
        if (id.merchantId == bytes32(0)) revert NotRegistered();

        uint256 nonce = nonces[v.merchant]++;
        bytes32 digest = _hashTypedDataV4(
            keccak256(abi.encode(DECISION_TYPEHASH, voucherHash, uint8(decision), casesReceived, noteHash, nonce))
        );
        if (!SignatureChecker.isValidSignatureNow(v.merchant, digest, merchantSig)) revert BadSignature();

        v.status = Status.Decided;
        v.decision = decision;
        v.casesReceived = casesReceived;
        v.noteHash = noteHash;
        v.decidedAt = uint64(block.timestamp);
        emit DeliveryDecided(
            voucherHash, v.poolId, v.merchant, v.distributor, decision, casesReceived, id.merchantId, id.shopName
        );
    }

    /// @notice The distributor withdraws a voucher it raised (e.g. wrong shop or wrong cases).
    function cancelVoucher(bytes32 voucherHash, bytes calldata distributorSig) external onlyRole(OPERATOR_ROLE) {
        Voucher storage v = _vouchers[voucherHash];
        if (v.status == Status.None) revert UnknownVoucher();
        if (v.status != Status.Issued) revert NotIssued();
        uint256 nonce = nonces[v.distributor]++;
        bytes32 digest = _hashTypedDataV4(keccak256(abi.encode(CANCEL_TYPEHASH, voucherHash, nonce)));
        if (!SignatureChecker.isValidSignatureNow(v.distributor, digest, distributorSig)) revert BadSignature();
        v.status = Status.Cancelled;
        emit VoucherCancelled(voucherHash, v.poolId, v.distributor);
    }

    // ---------------------------------------------------------------- views

    function hashVoucher(VoucherInput calldata v) public pure returns (bytes32) {
        return keccak256(
            abi.encode(v.voucherId, v.poolId, v.merchant, v.distributor, v.cases, v.amount, v.expiresAt, v.salt)
        );
    }

    function getVoucher(bytes32 voucherHash) external view returns (Voucher memory) {
        return _vouchers[voucherHash];
    }

    function identityOf(address wallet) external view returns (Identity memory) {
        return _identities[wallet];
    }

    function isRegistered(address wallet) external view returns (bool) {
        return _identities[wallet].merchantId != bytes32(0);
    }

    function domainSeparator() external view returns (bytes32) {
        return _domainSeparatorV4();
    }
}
