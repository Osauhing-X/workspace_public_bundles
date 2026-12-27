# Connect Premium

Use the verified Osaühing X public bundle in Workspace. This preview requires Core support for installation references and external link confirmation, plus the Iseteenindus guest management API. The payment environment is sandbox only.

1. Enable Connect and choose **Subscribe**. Confirm that the destination is iseteenindus.oux.ee.
2. Enter a subscription email, choose recurring billing or prepaid days and complete checkout. No account login is required.
3. Approve management only if the reference matches your own Connect panel. The payment tab closes after approval where the browser permits it. Return to the original tab if necessary. Connect rechecks automatically for up to 30 minutes. Use **Refresh** to retry later.
4. Check the current period, review payments or stop renewal. A request remains pending until billing processing confirms it. Prepaid time remains available.

Only paid invoices for this order are eligible. The latest 100 are checked when refreshing. PDFs up to 512 KiB are archived under the installed add-on’s `data/invoices/` directory. Failed or oversized downloads stay available through Iseteenindus.

The verified email account can also manage orders in [Iseteenindus](https://iseteenindus.oux.ee/@/connect). Do not share the package state or copy it to a different installation. Discovery and package installation are separate operations.

## Test package delivery

Use only an isolated test Core with a trusted test issuer. The host must support catalogue delivery and explicitly pin CORE_CATALOGUE_TEST_ENDPOINT to https://iseteenindus.oux.ee/@_account/connect/order. Leave it unset outside testing. The issuer must have test billing and a pinned archive release configured. Only test-mode responses are accepted.

After approving a paid test order, open Packages, expand the matching Premium card and choose Install. Review the release ID and version before confirming. A fresh authorization and archive validation precede installation. Review the disabled package and its permissions before enabling it. Hiding previews in Package settings does not revoke a subscription or uninstall packages.
