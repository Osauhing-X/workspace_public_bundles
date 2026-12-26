# Extaas Connect

Public Workspace add-on for linking an installation to an Extaas account.

## Install

1. In **Library → Source → GitHub**, add the public repository `https://github.com/Osauhing-X/workspace_public_bundles`, branch **starter** (the retired `connect` branch is not available).
2. Open **Discovery**, install Connect from that verified Osaühing X source, and enable the installed add-on. The standard preinstallation also installs it disabled; no second installation is necessary.
3. Open its account connection panel, choose **Connect account**, then sign in to [OUX Iseteenindus](https://iseteenindus.oux.ee/et/connect) using the supplied confirmation link. Compare and approve the displayed code. Return to Core and check the connection.

If Core reports account linking disabled, first check that the verified installed add-on is enabled. The installation administrator controls the native Connect service configuration. The issuer must be available; never paste GitHub credentials into Connect.

## Catalogue and package access

The [Workspace package catalogue](https://workspace.oux.ee/connect/library/) provides published previews. These are not a repository connection or an entitlement. Public package sources can be connected in **Library → Source → GitHub** and installed through Discovery. For example, the public `workspace_public_bundles` repository has a `development` branch containing the GitHub add-on. Private sources require their own authorized access; the account-link operation does not grant access to repositories or paid packages.

This package uses the native Workspace UI contract `extaas-connect-account-v1`. It requires Core support for that contract. The Core host compiles the account panel; it does not execute arbitrary Svelte files from packages. The UI source is included in ui/account_link.svelte. Older Core builds can list the manifest but do not provide this package's account panel.

## Scope

- Displays connection status and the linked account.
- Starts account linking and checks the confirmation.
- Links to Iseteenindus for service management.
- Ships no issuer keys, administrator passwords or installation secrets.
- Declares no module API actions, automatic payment actions or public webhooks.

The Core host retains encrypted connection state and authenticates all account requests. Removing or disabling this package does not revoke a connection at the account service. Manage linked installations in Iseteenindus. Paid access is checked separately; installing this integration does not purchase or grant a service.

The legacy catalogue transport is not a Source entry. Existing installed packages and Core-owned connection state are retained during migration.

See [API](api/README.md), [documentation](docs/README.md) and [changelog](CHANGELOG.md).
