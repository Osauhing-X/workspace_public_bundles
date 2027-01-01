# Changelog

## 1.1.32 — 2026-12-31 (metadata migration draft)

- Move the single descriptor and package documentation under `meta/` without changing the package identity or runtime paths.

## 1.1.30

- Display the new Connect Premium rates: €5 per completed 24-hour day billed monthly, or €10 per prepaid day. Historical invoice and usage amounts still come from the server.

## 1.1.29

- Require the current Core installation ID before displaying saved billing data or using an existing order. Unbound records stay untouched.
- Discard payment timestamps and unexpected payment metadata on outstanding invoices.

## 1.1.28

- Align invoice totals and label paid, unpaid, overdue and unverified balances. Enlarge PDF controls on small screens.

## 1.1.27

- Use the Core clock for invoice deadlines even when the browser clock is wrong. Update overdue balances without an extra invoice request.

## 1.1.26

- Show the latest payment status even when a manual PDF save fails. Keep earlier invoice copies and allow a retry.

## 1.1.23

- Save a paid invoice manually even if its unpaid copy was already archived. Keep both versions and the existing 12-hour schedule.

## 1.1.22

- Show a pending payment check instead of the previous balance while invoices refresh.

## 1.1.21

- Clear outdated invoice rows when both billing and local storage are unavailable. Restoring access brings saved PDF downloads back without a reload.

## 1.1.0

- Added installation-scoped sandbox checkout, current usage, renewal cancellation and local paid invoice downloads.


## 1.0.3 — 2026-12-25

- Corrected the source branch to `starter` and clarified enabling the verified installed add-on before connecting an account.
- Linked the current Workspace catalogue and distinguished public previews from repository access and paid entitlements.
- No account linking, entitlement or repository permissions changed.

## 1.0.0 — 2026-10-30

- Initial public account-connection integration and native Workspace panel contract.
- Documented authenticated Core endpoints and the server/client boundary.
