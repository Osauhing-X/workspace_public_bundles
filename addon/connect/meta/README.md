# Connect Premium

Use the verified Osaühing X public bundle in Workspace. This preview requires Core support for installation references and external link confirmation, plus the Iseteenindus guest management API. The payment environment is sandbox only.

## Installation and storage boundary

A fresh installation starts with empty state. A saved order must carry the current Core installation ID, even when two installations share the same billing email. If verification fails, Connect keeps the record untouched and suppresses order details and billing requests. Check the original installation and its backup before attempting recovery. Never edit the stored ID to transfer access.

This version uses ordinary Core package state. Treat that storage and its backups as sensitive because the order management credential is stored there. The optional Core server-only storage feature requires separate host enrollment and migration review. This package does not activate it.

## Subscribe and manage

New-order price reference: **Monthly €5 per completed 24-hour day**, invoiced monthly, or **Prepaid €10 per day**, paid once for the selected period. The displayed estimate is not a payment confirmation; existing invoice and usage amounts are returned by the trusted server. Roll out the pricing UI only with the matching verified server and sandbox Stripe catalogue. This release keeps sandbox-only checkout and does not configure or activate live billing.

1. Enable Connect, enter the billing email and select monthly billing or prepaid days. Review the price and confirm the terms.
2. Select **Review payment**, then **Continue to Stripe**. Confirm the checkout.stripe.com destination in Core. Check the installation reference before paying. No Iseteenindus sign-in or separate Workspace linking is needed.
3. Return to the original Connect tab. The payment tab uses a temporary Iseteenindus return page to close itself where supported. Connect checks for confirmation for up to 30 minutes. Use **Refresh** if you return later.
4. To end recurring billing, choose **Stop renewal** and confirm. Check the status again if cancellation is pending. Paid access remains available until the end of the paid period.

## Invoices and payments

Connect checks invoice history when opened and every 12 hours while open. Reopening within 12 hours uses the saved result. The balance shows overdue and unpaid amounts or confirms that all invoices are paid. An incomplete or stale result does not confirm payment.

This installation shows outstanding invoices and up to five payments across its retained orders. If any bounded provider paid-history scan is incomplete, stale or unavailable, the add-on labels the list as latest observed payments only; the payment-history coverage is independent of the unpaid balance. Choose **Save PDF** to store a copy under the installed add-on’s `data/invoices/` directory. Choose **Download PDF** for a browser copy. PDFs are never saved automatically. The local limit is 512 KiB per PDF. Use Iseteenindus for larger files, older invoices or other installations.

The verified email account can also manage orders in [Iseteenindus](https://iseteenindus.oux.ee/@/connect). Do not share the package state or copy it to a different installation. Discovery and package installation are separate operations.

## Test package delivery

Use only an isolated test Core with a trusted test issuer. The host must support catalogue delivery and explicitly pin CORE_CATALOGUE_TEST_ENDPOINT to https://iseteenindus.oux.ee/@_account/connect/order. Leave it unset outside testing. The issuer must have test billing and a pinned archive release configured. Only test-mode responses are accepted.

After approving a paid test order, open Packages, expand the matching Premium card and choose Install. Review the release ID and version before confirming. A fresh authorization and archive validation precede installation. Review the disabled package and its permissions before enabling it. Hiding previews in Package settings does not revoke a subscription or uninstall packages.


Metadata layout: the package descriptor is `meta/manifest.json`; UI, code, build commands and runtime paths remain relative to the original package root. Requires compatible Core metadata locator before release.
