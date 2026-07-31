# UMBRA Snap: setup and test

This can't be verified from my side, Snaps require MetaMask Flask (the
developer build) running in a real browser. These are the exact steps to
get it running and see it actually work.

## 1. Install MetaMask Flask

Regular MetaMask does not support loading unpublished/local Snaps. Flask
is a separate extension that can run alongside your normal MetaMask or
Rabby, it won't interfere with anything you've already got installed.

Get it from: https://metamask.io/flask/

## 2. Scaffold with the official tool, don't hand-write the manifest

Snap manifest schemas change between SDK versions, so let the real
scaffolder generate the correct package.json/manifest.json for whatever
version is current right now, rather than trusting a hand-written one
that might be stale.

```powershell
cd C:\Users\DELL 7400\Downloads\umbra\umbra
npx @metamask/create-snap@latest
```

It'll ask a few questions (project name, template), pick the "hello
snap" / default JavaScript template when prompted. This creates a new
folder with a working, correctly-versioned scaffold.

## 3. Drop in the real logic

Replace the generated project's `src/index.js` (or `src/index.ts`, if it
scaffolded TypeScript, just rename the extension and it'll still work,
this file has no TS-only syntax) with the `snap/src/index.js` file from
this repo. That file is the actual UMBRA logic, everything else the
scaffolder generated (build config, manifest, package.json) can stay as
generated.

## 4. Add the home-page permission

Open the generated `snap.manifest.json` and make sure `initialPermissions`
includes:

```json
"endowment:page-home": {},
"endowment:ethereum-provider": {}
```

The scaffolder may already include `endowment:ethereum-provider` by
default depending on the template chosen, add `endowment:page-home` if
it's missing, that's what makes the panel show up when you open the
Snap in MetaMask Flask.

## 5. Run it

```powershell
npm install
npm run build
npm run serve
```

Then in the browser with Flask installed, go to the local URL it prints
(usually `http://localhost:8080`), it'll offer to install the Snap in
Flask. Approve it.

## 6. Confirm it works

Open the Flask extension, find UMBRA in the Snaps list, its home page
should show your real connected wallet's voting weight, faucet-claimed
status, and the DAO's total proposal count, read live from Sepolia. Try
switching to a wallet you haven't claimed on yet, "Faucet claimed"
should correctly flip to "No."

If `eth_call` fails or shows garbled numbers, the most likely cause is
the wrong network selected in Flask, it needs to be pointed at Sepolia.

## What this snap does and doesn't do, precisely

**Does:** reads real public state (voting weight, faucet status, total
proposal count) directly from the deployed Sepolia contracts, shown
inside MetaMask's own interface, no dApp tab needed.

**Doesn't:** decrypt anything. Payout amounts, swap sizes, and individual
ballots stay encrypted and require the full Nox SDK, which is not
verified to run inside a Snap's locked-down sandbox. This panel is
governance *visibility* inside a wallet, not confidential computation
inside a wallet. Being precise about that distinction matters more than
the feature itself.
