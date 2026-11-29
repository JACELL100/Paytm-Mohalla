// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {DeliveryLedger} from "../src/DeliveryLedger.sol";

contract DeliveryLedgerTest is Test {
    DeliveryLedger ledger;

    address admin = address(0xA11CE);
    address operator = address(0x0909);

    uint256 constant PK_SHOP = 0x1111;
    uint256 constant PK_SHOP2 = 0x2222;
    uint256 constant PK_DIST = 0xD157;
    uint256 constant PK_EVIL = 0xBAD;
    address shop;
    address shop2;
    address dist;
    address evil;

    bytes32 constant MID = bytes32(bytes16(0x2f1e0c9b8a7d4e3f9a1b2c3d4e5f6071));
    bytes32 constant MID2 = bytes32(bytes16(0x99999999888877776666555544443333));
    bytes32 constant POOL = keccak256("pool-1");
    string constant SHOP_NAME = "TEST Asha Kirana";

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
        DeliveryLedger.Decision decision,
        uint32 casesReceived,
        bytes32 merchantId,
        string shopName
    );
    event VoucherCancelled(bytes32 indexed voucherHash, bytes32 indexed poolId, address indexed distributor);

    function setUp() public {
        shop = vm.addr(PK_SHOP);
        shop2 = vm.addr(PK_SHOP2);
        dist = vm.addr(PK_DIST);
        evil = vm.addr(PK_EVIL);
        ledger = new DeliveryLedger(admin, operator);
        vm.warp(1_800_000_000);
        vm.prank(operator);
        ledger.registerIdentity(shop, MID, SHOP_NAME);
    }

    // ---------------------------------------------------------------- helpers

    function _input(address merchant, uint32 cases, bytes32 salt) internal view returns (DeliveryLedger.VoucherInput memory) {
        return DeliveryLedger.VoucherInput({
            voucherId: keccak256(abi.encode("voucher", salt)),
            poolId: POOL,
            merchant: merchant,
            distributor: dist,
            cases: cases,
            amount: uint256(cases) * 85_360,
            expiresAt: uint64(block.timestamp + 1 days),
            salt: salt
        });
    }

    function _sign(uint256 pk, bytes32 structHash) internal view returns (bytes memory) {
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", ledger.domainSeparator(), structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, digest);
        return abi.encodePacked(r, s, v);
    }

    function _issueSig(uint256 pk, DeliveryLedger.VoucherInput memory v, bytes32 h, uint256 nonce)
        internal
        view
        returns (bytes memory)
    {
        return _sign(pk, keccak256(abi.encode(ledger.ISSUE_TYPEHASH(), h, v.poolId, v.merchant, v.cases, v.expiresAt, nonce)));
    }

    function _decisionSig(uint256 pk, bytes32 h, DeliveryLedger.Decision d, uint32 got, bytes32 note, uint256 nonce)
        internal
        view
        returns (bytes memory)
    {
        return _sign(pk, keccak256(abi.encode(ledger.DECISION_TYPEHASH(), h, uint8(d), got, note, nonce)));
    }

    function _issue(DeliveryLedger.VoucherInput memory v) internal returns (bytes32 h) {
        h = ledger.hashVoucher(v);
        bytes memory sig = _issueSig(PK_DIST, v, h, ledger.nonces(dist));
        vm.prank(operator);
        ledger.issueVoucher(v, h, sig);
    }

    function _decide(bytes32 h, uint256 pk, address signer, DeliveryLedger.Decision d, uint32 got) internal {
        bytes32 note = keccak256("ok");
        bytes memory sig = _decisionSig(pk, h, d, got, note, ledger.nonces(signer));
        vm.prank(operator);
        ledger.recordDecision(h, d, got, note, sig);
    }

    // ---------------------------------------------------------------- identity

    function test_RegisterIdentity() public view {
        DeliveryLedger.Identity memory id = ledger.identityOf(shop);
        assertEq(id.merchantId, MID);
        assertEq(id.shopName, SHOP_NAME);
        assertEq(id.attestedAt, block.timestamp);
        assertEq(ledger.walletOfMerchantId(MID), shop);
        assertTrue(ledger.isRegistered(shop));
        assertFalse(ledger.isRegistered(shop2));
    }

    function test_RegisterIdentity_EmitsAndUpdatesName() public {
        vm.expectEmit(true, true, false, true);
        emit IdentityRegistered(shop, MID, "TEST Asha Kirana & Sons", uint64(block.timestamp));
        vm.prank(operator);
        ledger.registerIdentity(shop, MID, "TEST Asha Kirana & Sons");
        assertEq(ledger.identityOf(shop).shopName, "TEST Asha Kirana & Sons");
    }

    function test_RegisterIdentity_OnlyOperator() public {
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, evil, ledger.OPERATOR_ROLE())
        );
        vm.prank(evil);
        ledger.registerIdentity(evil, MID2, "Fake");
    }

    function test_RegisterIdentity_CannotStealMerchantIdOrRebindWallet() public {
        vm.startPrank(operator);
        vm.expectRevert(DeliveryLedger.IdentityTaken.selector);
        ledger.registerIdentity(shop2, MID, "Impostor"); // MID already bound to `shop`
        vm.expectRevert(DeliveryLedger.IdentityTaken.selector);
        ledger.registerIdentity(shop, MID2, "Other shop"); // `shop` already bound to MID
        vm.expectRevert(DeliveryLedger.BadParams.selector);
        ledger.registerIdentity(shop2, bytes32(0), "x");
        vm.expectRevert(DeliveryLedger.BadParams.selector);
        ledger.registerIdentity(shop2, MID2, "");
        vm.stopPrank();
    }

    // ---------------------------------------------------------------- happy path

    function test_HappyPath_IssueAndReceive() public {
        DeliveryLedger.VoucherInput memory v = _input(shop, 4, bytes32(uint256(1)));
        bytes32 h = ledger.hashVoucher(v);
        bytes memory sig = _issueSig(PK_DIST, v, h, 0);

        vm.expectEmit(true, true, true, true);
        emit VoucherIssued(h, POOL, shop, dist, 4, 4 * 85_360, v.expiresAt);
        vm.prank(operator);
        ledger.issueVoucher(v, h, sig);

        DeliveryLedger.Voucher memory s = ledger.getVoucher(h);
        assertEq(uint8(s.status), uint8(DeliveryLedger.Status.Issued));
        assertEq(s.merchant, shop);
        assertEq(s.distributor, dist);
        assertEq(s.cases, 4);
        assertEq(s.issuedAt, block.timestamp);
        assertEq(ledger.nonces(dist), 1);

        bytes32 note = keccak256("ok");
        bytes memory dsig = _decisionSig(PK_SHOP, h, DeliveryLedger.Decision.Received, 4, note, 0);
        vm.expectEmit(true, true, true, true);
        emit DeliveryDecided(h, POOL, shop, dist, DeliveryLedger.Decision.Received, 4, MID, SHOP_NAME);
        vm.prank(operator);
        ledger.recordDecision(h, DeliveryLedger.Decision.Received, 4, note, dsig);

        s = ledger.getVoucher(h);
        assertEq(uint8(s.status), uint8(DeliveryLedger.Status.Decided));
        assertEq(uint8(s.decision), uint8(DeliveryLedger.Decision.Received));
        assertEq(s.casesReceived, 4);
        assertEq(s.noteHash, note);
        assertEq(s.decidedAt, block.timestamp);
        assertEq(ledger.nonces(shop), 1);
    }

    function test_Partial_And_NotReceived() public {
        bytes32 h1 = _issue(_input(shop, 5, bytes32(uint256(1))));
        _decide(h1, PK_SHOP, shop, DeliveryLedger.Decision.Partial, 3);
        assertEq(ledger.getVoucher(h1).casesReceived, 3);

        bytes32 h2 = _issue(_input(shop, 5, bytes32(uint256(2))));
        _decide(h2, PK_SHOP, shop, DeliveryLedger.Decision.NotReceived, 0);
        assertEq(uint8(ledger.getVoucher(h2).decision), uint8(DeliveryLedger.Decision.NotReceived));
        assertEq(ledger.nonces(shop), 2);
        assertEq(ledger.nonces(dist), 2);
    }

    // ---------------------------------------------------------------- tampering / forgery

    function test_Revert_HashMismatch_TamperedFields() public {
        DeliveryLedger.VoucherInput memory v = _input(shop, 4, bytes32(uint256(1)));
        bytes32 h = ledger.hashVoucher(v);
        bytes memory sig = _issueSig(PK_DIST, v, h, 0);
        v.cases = 40; // QR claims more cases than the hash commits to
        vm.expectRevert(DeliveryLedger.HashMismatch.selector);
        vm.prank(operator);
        ledger.issueVoucher(v, h, sig);
    }

    function test_Revert_ForgedDistributorSignature() public {
        DeliveryLedger.VoucherInput memory v = _input(shop, 4, bytes32(uint256(1)));
        bytes32 h = ledger.hashVoucher(v);
        bytes memory sig = _issueSig(PK_EVIL, v, h, 0); // someone else signs as the distributor
        vm.expectRevert(DeliveryLedger.BadSignature.selector);
        vm.prank(operator);
        ledger.issueVoucher(v, h, sig);
    }

    function test_Revert_WrongDistributorInVoucher() public {
        // evil signs correctly for itself but the voucher names `dist` -> signature doesn't match `dist`
        DeliveryLedger.VoucherInput memory v = _input(shop, 4, bytes32(uint256(1)));
        bytes32 h = ledger.hashVoucher(v);
        bytes memory sig = _issueSig(PK_EVIL, v, h, ledger.nonces(evil));
        vm.expectRevert(DeliveryLedger.BadSignature.selector);
        vm.prank(operator);
        ledger.issueVoucher(v, h, sig);
    }

    function test_Revert_WrongMerchantSignature() public {
        vm.prank(operator);
        ledger.registerIdentity(shop2, MID2, "TEST Other Shop");
        bytes32 h = _issue(_input(shop, 4, bytes32(uint256(1))));
        // another registered shop (the QR was copied to it) tries to sign the decision
        bytes memory sig = _decisionSig(PK_SHOP2, h, DeliveryLedger.Decision.Received, 4, bytes32(0), 0);
        vm.expectRevert(DeliveryLedger.BadSignature.selector);
        vm.prank(operator);
        ledger.recordDecision(h, DeliveryLedger.Decision.Received, 4, bytes32(0), sig);
    }

    function test_Revert_DecisionFieldsTampered() public {
        bytes32 h = _issue(_input(shop, 4, bytes32(uint256(1))));
        // shop signed "not received" but the relayer submits "received"
        bytes memory sig = _decisionSig(PK_SHOP, h, DeliveryLedger.Decision.NotReceived, 0, bytes32(0), 0);
        vm.expectRevert(DeliveryLedger.BadSignature.selector);
        vm.prank(operator);
        ledger.recordDecision(h, DeliveryLedger.Decision.Received, 4, bytes32(0), sig);
    }

    function test_Revert_OnlyOperatorRelays() public {
        DeliveryLedger.VoucherInput memory v = _input(shop, 4, bytes32(uint256(1)));
        bytes32 h = ledger.hashVoucher(v);
        bytes memory sig = _issueSig(PK_DIST, v, h, 0);
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, evil, ledger.OPERATOR_ROLE())
        );
        vm.prank(evil);
        ledger.issueVoucher(v, h, sig);
    }

    // ---------------------------------------------------------------- replay / single use

    function test_Revert_ReplayIssue() public {
        DeliveryLedger.VoucherInput memory v = _input(shop, 4, bytes32(uint256(1)));
        bytes32 h = ledger.hashVoucher(v);
        bytes memory sig = _issueSig(PK_DIST, v, h, 0);
        vm.startPrank(operator);
        ledger.issueVoucher(v, h, sig);
        vm.expectRevert(DeliveryLedger.VoucherExists.selector);
        ledger.issueVoucher(v, h, sig);
        vm.stopPrank();
    }

    function test_Revert_ReplayIssueSignatureOnNewVoucher() public {
        // an old distributor signature (nonce 0) can't be reused once the nonce moved on
        DeliveryLedger.VoucherInput memory v1 = _input(shop, 4, bytes32(uint256(1)));
        _issue(v1);
        DeliveryLedger.VoucherInput memory v2 = _input(shop, 4, bytes32(uint256(2)));
        bytes32 h2 = ledger.hashVoucher(v2);
        bytes memory stale = _issueSig(PK_DIST, v2, h2, 0);
        vm.expectRevert(DeliveryLedger.BadSignature.selector);
        vm.prank(operator);
        ledger.issueVoucher(v2, h2, stale);
    }

    function test_Revert_ReplayDecisionSignature() public {
        bytes32 h1 = _issue(_input(shop, 4, bytes32(uint256(1))));
        bytes32 h2 = _issue(_input(shop, 4, bytes32(uint256(2))));
        bytes memory sig = _decisionSig(PK_SHOP, h1, DeliveryLedger.Decision.Received, 4, bytes32(0), 0);
        vm.prank(operator);
        ledger.recordDecision(h1, DeliveryLedger.Decision.Received, 4, bytes32(0), sig);
        // same signature on another voucher, and a re-signed nonce-0 one, both fail
        vm.expectRevert(DeliveryLedger.BadSignature.selector);
        vm.prank(operator);
        ledger.recordDecision(h2, DeliveryLedger.Decision.Received, 4, bytes32(0), sig);
        bytes memory stale = _decisionSig(PK_SHOP, h2, DeliveryLedger.Decision.Received, 4, bytes32(0), 0);
        vm.expectRevert(DeliveryLedger.BadSignature.selector);
        vm.prank(operator);
        ledger.recordDecision(h2, DeliveryLedger.Decision.Received, 4, bytes32(0), stale);
    }

    function test_Revert_DoubleDecision() public {
        bytes32 h = _issue(_input(shop, 4, bytes32(uint256(1))));
        _decide(h, PK_SHOP, shop, DeliveryLedger.Decision.Partial, 2);
        bytes memory sig = _decisionSig(PK_SHOP, h, DeliveryLedger.Decision.Received, 4, bytes32(0), ledger.nonces(shop));
        vm.expectRevert(DeliveryLedger.NotIssued.selector);
        vm.prank(operator);
        ledger.recordDecision(h, DeliveryLedger.Decision.Received, 4, bytes32(0), sig);
    }

    function test_Revert_UnknownVoucher() public {
        bytes32 h = keccak256("forged");
        bytes memory sig = _decisionSig(PK_SHOP, h, DeliveryLedger.Decision.Received, 4, bytes32(0), 0);
        vm.expectRevert(DeliveryLedger.UnknownVoucher.selector);
        vm.prank(operator);
        ledger.recordDecision(h, DeliveryLedger.Decision.Received, 4, bytes32(0), sig);
    }

    // ---------------------------------------------------------------- expiry

    function test_Revert_IssueAlreadyExpired() public {
        DeliveryLedger.VoucherInput memory v = _input(shop, 4, bytes32(uint256(1)));
        v.expiresAt = uint64(block.timestamp);
        bytes32 h = ledger.hashVoucher(v);
        bytes memory sig = _issueSig(PK_DIST, v, h, 0);
        vm.expectRevert(DeliveryLedger.Expired.selector);
        vm.prank(operator);
        ledger.issueVoucher(v, h, sig);
    }

    function test_Revert_DecisionAfterExpiry() public {
        DeliveryLedger.VoucherInput memory v = _input(shop, 4, bytes32(uint256(1)));
        bytes32 h = _issue(v);
        vm.warp(v.expiresAt + 1);
        bytes memory sig = _decisionSig(PK_SHOP, h, DeliveryLedger.Decision.Received, 4, bytes32(0), 0);
        vm.expectRevert(DeliveryLedger.Expired.selector);
        vm.prank(operator);
        ledger.recordDecision(h, DeliveryLedger.Decision.Received, 4, bytes32(0), sig);
    }

    function test_DecisionAtExactExpiryIsAllowed() public {
        DeliveryLedger.VoucherInput memory v = _input(shop, 4, bytes32(uint256(1)));
        bytes32 h = _issue(v);
        vm.warp(v.expiresAt);
        _decide(h, PK_SHOP, shop, DeliveryLedger.Decision.Received, 4);
        assertEq(uint8(ledger.getVoucher(h).status), uint8(DeliveryLedger.Status.Decided));
    }

    // ---------------------------------------------------------------- identity required

    function test_Revert_IssueForUnregisteredShop() public {
        DeliveryLedger.VoucherInput memory v = _input(shop2, 4, bytes32(uint256(1)));
        bytes32 h = ledger.hashVoucher(v);
        bytes memory sig = _issueSig(PK_DIST, v, h, 0);
        vm.expectRevert(DeliveryLedger.NotRegistered.selector);
        vm.prank(operator);
        ledger.issueVoucher(v, h, sig);
    }

    // ---------------------------------------------------------------- decision rules

    function test_Revert_PartialCasesAboveIssued() public {
        bytes32 h = _issue(_input(shop, 4, bytes32(uint256(1))));
        vm.startPrank(operator);
        bytes memory sig = _decisionSig(PK_SHOP, h, DeliveryLedger.Decision.Partial, 5, bytes32(0), 0);
        vm.expectRevert(DeliveryLedger.BadDecision.selector);
        ledger.recordDecision(h, DeliveryLedger.Decision.Partial, 5, bytes32(0), sig);
        sig = _decisionSig(PK_SHOP, h, DeliveryLedger.Decision.Partial, 4, bytes32(0), 0);
        vm.expectRevert(DeliveryLedger.BadDecision.selector); // partial must be fewer than issued
        ledger.recordDecision(h, DeliveryLedger.Decision.Partial, 4, bytes32(0), sig);
        sig = _decisionSig(PK_SHOP, h, DeliveryLedger.Decision.Partial, 0, bytes32(0), 0);
        vm.expectRevert(DeliveryLedger.BadDecision.selector);
        ledger.recordDecision(h, DeliveryLedger.Decision.Partial, 0, bytes32(0), sig);
        vm.stopPrank();
    }

    function test_Revert_ReceivedOrNotReceivedWithWrongCases() public {
        bytes32 h = _issue(_input(shop, 4, bytes32(uint256(1))));
        vm.startPrank(operator);
        vm.expectRevert(DeliveryLedger.BadDecision.selector);
        ledger.recordDecision(h, DeliveryLedger.Decision.Received, 3, bytes32(0), "");
        vm.expectRevert(DeliveryLedger.BadDecision.selector);
        ledger.recordDecision(h, DeliveryLedger.Decision.NotReceived, 1, bytes32(0), "");
        vm.expectRevert(DeliveryLedger.BadDecision.selector);
        ledger.recordDecision(h, DeliveryLedger.Decision.None, 0, bytes32(0), "");
        vm.stopPrank();
    }

    // ---------------------------------------------------------------- cancel

    function test_CancelVoucher() public {
        bytes32 h = _issue(_input(shop, 4, bytes32(uint256(1))));
        bytes memory sig = _sign(PK_DIST, keccak256(abi.encode(ledger.CANCEL_TYPEHASH(), h, ledger.nonces(dist))));
        vm.expectEmit(true, true, true, true);
        emit VoucherCancelled(h, POOL, dist);
        vm.prank(operator);
        ledger.cancelVoucher(h, sig);
        assertEq(uint8(ledger.getVoucher(h).status), uint8(DeliveryLedger.Status.Cancelled));

        bytes memory dsig = _decisionSig(PK_SHOP, h, DeliveryLedger.Decision.Received, 4, bytes32(0), 0);
        vm.expectRevert(DeliveryLedger.NotIssued.selector);
        vm.prank(operator);
        ledger.recordDecision(h, DeliveryLedger.Decision.Received, 4, bytes32(0), dsig);
    }

    function test_Revert_CancelByNonDistributor() public {
        bytes32 h = _issue(_input(shop, 4, bytes32(uint256(1))));
        bytes memory sig = _sign(PK_SHOP, keccak256(abi.encode(ledger.CANCEL_TYPEHASH(), h, ledger.nonces(shop))));
        vm.expectRevert(DeliveryLedger.BadSignature.selector);
        vm.prank(operator);
        ledger.cancelVoucher(h, sig);
    }

    function test_Revert_DecidedVoucherCannotBeCancelled() public {
        bytes32 h = _issue(_input(shop, 4, bytes32(uint256(1))));
        _decide(h, PK_SHOP, shop, DeliveryLedger.Decision.Received, 4);
        bytes memory sig = _sign(PK_DIST, keccak256(abi.encode(ledger.CANCEL_TYPEHASH(), h, ledger.nonces(dist))));
        vm.expectRevert(DeliveryLedger.NotIssued.selector);
        vm.prank(operator);
        ledger.cancelVoucher(h, sig);
    }

    function test_Revert_CancelledVoucherCannotBeReissuedOrRecancelled() public {
        DeliveryLedger.VoucherInput memory v = _input(shop, 4, bytes32(uint256(1)));
        bytes32 h = _issue(v);
        bytes memory sig = _sign(PK_DIST, keccak256(abi.encode(ledger.CANCEL_TYPEHASH(), h, ledger.nonces(dist))));
        vm.startPrank(operator);
        ledger.cancelVoucher(h, sig);
        vm.expectRevert(DeliveryLedger.NotIssued.selector);
        ledger.cancelVoucher(h, sig);
        bytes memory isig = _issueSig(PK_DIST, v, h, ledger.nonces(dist));
        vm.expectRevert(DeliveryLedger.VoucherExists.selector);
        ledger.issueVoucher(v, h, isig);
        vm.stopPrank();
    }

    // ---------------------------------------------------------------- signature domain / type binding

    function test_Revert_SignatureForAnotherDeploymentRejected() public {
        // a distributor signature made for a different ledger (other chain or redeploy) is not valid here
        DeliveryLedger other = new DeliveryLedger(admin, operator);
        DeliveryLedger.VoucherInput memory v = _input(shop, 4, bytes32(uint256(1)));
        bytes32 h = ledger.hashVoucher(v);
        bytes32 structHash = keccak256(abi.encode(ledger.ISSUE_TYPEHASH(), h, v.poolId, v.merchant, v.cases, v.expiresAt, uint256(0)));
        (uint8 sv, bytes32 r, bytes32 ss) =
            vm.sign(PK_DIST, keccak256(abi.encodePacked("\x19\x01", other.domainSeparator(), structHash)));
        vm.expectRevert(DeliveryLedger.BadSignature.selector);
        vm.prank(operator);
        ledger.issueVoucher(v, h, abi.encodePacked(r, ss, sv));
    }

    function test_Revert_CancelSignatureCannotDecide() public {
        // a signature over a different EIP-712 type (cancel) can't be passed off as a decision
        bytes32 h = _issue(_input(shop, 4, bytes32(uint256(1))));
        bytes memory sig = _sign(PK_SHOP, keccak256(abi.encode(ledger.CANCEL_TYPEHASH(), h, uint256(0))));
        vm.expectRevert(DeliveryLedger.BadSignature.selector);
        vm.prank(operator);
        ledger.recordDecision(h, DeliveryLedger.Decision.Received, 4, bytes32(0), sig);
    }

    // ---------------------------------------------------------------- non-anonymous decision / identity

    function test_DecisionEventNamesShopFromRegistry() public {
        bytes32 h = _issue(_input(shop, 4, bytes32(uint256(1))));
        // operator re-attests a new shop name before the decision: the event carries the current attested identity
        vm.prank(operator);
        ledger.registerIdentity(shop, MID, "TEST Asha Kirana & Sons");
        bytes32 note = keccak256("ok");
        bytes memory sig = _decisionSig(PK_SHOP, h, DeliveryLedger.Decision.NotReceived, 0, note, 0);
        vm.expectEmit(true, true, true, true);
        emit DeliveryDecided(h, POOL, shop, dist, DeliveryLedger.Decision.NotReceived, 0, MID, "TEST Asha Kirana & Sons");
        vm.prank(operator);
        ledger.recordDecision(h, DeliveryLedger.Decision.NotReceived, 0, note, sig);
    }

    function test_RegisterIdentity_ShopNameLengthBound() public {
        bytes memory max = new bytes(160);
        for (uint256 i; i < max.length; i++) max[i] = "a";
        vm.startPrank(operator);
        ledger.registerIdentity(shop2, MID2, string(max));
        vm.expectRevert(DeliveryLedger.BadParams.selector);
        ledger.registerIdentity(shop2, MID2, string(abi.encodePacked(max, "a")));
        vm.stopPrank();
    }

    // ---------------------------------------------------------------- roles / constructor

    function test_Revert_ConstructorZeroAddress() public {
        vm.expectRevert(DeliveryLedger.BadParams.selector);
        new DeliveryLedger(address(0), operator);
        vm.expectRevert(DeliveryLedger.BadParams.selector);
        new DeliveryLedger(admin, address(0));
    }

    function test_AdminRotatesOperator() public {
        address newOp = address(0x0A0A);
        bytes32 role = ledger.OPERATOR_ROLE();
        vm.startPrank(admin);
        ledger.grantRole(role, newOp);
        ledger.revokeRole(role, operator);
        vm.stopPrank();

        DeliveryLedger.VoucherInput memory v = _input(shop, 4, bytes32(uint256(1)));
        bytes32 h = ledger.hashVoucher(v);
        bytes memory sig = _issueSig(PK_DIST, v, h, 0);
        vm.expectRevert(abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, operator, role));
        vm.prank(operator);
        ledger.issueVoucher(v, h, sig);
        vm.prank(newOp);
        ledger.issueVoucher(v, h, sig);
        assertEq(uint8(ledger.getVoucher(h).status), uint8(DeliveryLedger.Status.Issued));
    }

    // ---------------------------------------------------------------- fuzz

    function testFuzz_HashBindsEveryField(uint32 cases, bytes32 salt) public view {
        vm.assume(cases > 0);
        DeliveryLedger.VoucherInput memory v = _input(shop, cases, salt);
        bytes32 h = ledger.hashVoucher(v);
        assertEq(
            h, keccak256(abi.encode(v.voucherId, v.poolId, v.merchant, v.distributor, v.cases, v.amount, v.expiresAt, v.salt))
        );
        v.merchant = shop2;
        assertTrue(ledger.hashVoucher(v) != h);
    }
}
