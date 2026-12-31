# AI Prompt

A free, local Workspace **Module** that turns package plans and Kanban-style requirements into a development brief for your own AI coding tool. It does not call an AI model, upload inputs, create credentials, or produce a signed/paid package.

## Use

1. Add the `starter` branch to Workspace sources and install **AI Prompt** from Discovery. Open its **AI Prompt** tab.
2. Choose an individual package or bundle, enter manifest details, and add requirement cards. Optionally add documented dependencies and API contracts without secrets.
3. Add real package manifests in **Connected packages** to search and select dependencies. Dependencies declared as `requires` are included recursively when their manifests are available. Missing dependencies are flagged; API contracts must be supplied from documentation. Installed packages are not scanned automatically.
4. Save the development, or preview files and choose **Finish & download ZIP**, which also saves a copy in Workspace. In **Develop existing**, choose a saved development to resume its settings, dependencies and requirement cards.
5. For a ZIP from an earlier version, use **Open an older ZIP** under Generated files. Save it to place it in the development list.

Developments are stored in the installed module’s Workspace state. The local owner account that can already manage this instance can access its saved developments; no third-party service or Connect account is involved. Keep a ZIP as a backup before uninstalling. A ZIP from an earlier version does not appear automatically in the saved list.

The ZIP holds a proposed manifest, prompt/API notes, requirements and folder guidance. A bundle also includes child manifest drafts. This is a development hand-off, not an installable Workspace bundle. It does not modify Core, Connect or any existing package. The current module version does not require Connect.

## Run tests

From this package root, run `node --test`. No dependencies are required.

## Core manifest compatibility

Service uses a stable Integration ID and exports as `kind: "integration"` with `service: true` under `services/`. Enter that ID when reopening an older Service brief that lacks it. New Application briefs suggest a static `public/` root and example ports starting at 4173. Review the port and create the site files before installation. An individual imported manifest keeps its existing runtime. The generated ZIP is a development brief. It contains no runnable site, credentials or automatic grants.

## Editing imported briefs

Imported briefs keep their original scope. Child IDs, package types and existing integration IDs stay fixed across edits, saves and reloads. Edit the name or version in place to keep the original declarations. To replace a child, remove it and add a new package with a different ID. The replacement starts with fresh settings. If an older saved brief lacks the original child manifests, re-import the original ZIP before exporting. Missing declarations cannot be recovered from the package list alone.


Metadata layout: the package descriptor is `meta/manifest.json`; UI, code, build commands and runtime paths remain relative to the original package root. Requires compatible Core metadata locator before release.
New individual development ZIPs emit `meta/manifest.json`; bundle development descriptors remain root `manifest.json` (not installable Type manifests), with canonical child `meta/manifest.json` paths. Legacy development ZIP import remains supported. Conflicting manifest copies are rejected.
