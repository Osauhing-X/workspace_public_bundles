# AI Prompt

A free, local Workspace **Module** that turns package plans and Kanban-style requirements into a development brief for your own AI coding tool. It does not call an AI model, upload inputs, create credentials, or produce a signed/paid package.

## Use

1. Add the `starter` branch to Workspace sources and install **AI Prompt** from Discovery. Open its **AI Prompt** tab.
2. Choose an individual package or bundle, enter manifest details, and add requirement cards. Optionally add documented dependencies and API contracts without secrets.
3. Generate and review the preview, copy the prompt, or download the ZIP.
4. To revise a brief, import a ZIP made with this module. The latest requirement cards are restored and the next export appends a revision.

The ZIP holds a proposed manifest, prompt/API notes, requirements and folder guidance. A bundle also includes child manifest drafts. This is a development hand-off, not an installable Workspace bundle. It does not modify Core, Connect or any existing package. The current module version does not require Connect.

## Run tests

From this package root, run `node --test test/generator.test.cjs`. No dependencies are required.
