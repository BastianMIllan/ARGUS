<p align="center">
  <img src=".github/assets/hero.svg" width="100%" alt="ARGUS ($ARGUS) on Solana: all-time-high market cap $1.0M. A stolen key can't empty the vault.">
</p>

<p align="center">
  <a href="https://gmgn.ai/sol/token/EbD3Qptmezx1mEwMfa88q5L5CrA4QrBwmvvZUhEapump"><img src=".github/assets/btn-chart.svg" height="34" alt="ARGUS chart on GMGN"></a>
</p>

**ARGUS** is a Solana wallet where a stolen seed phrase is not enough to take your funds. It ships as
a Chrome extension, with a mobile web version. Savings sit in a Squads V4 2-of-2 vault: your wallet
holds one key, the ARGUS server holds the other, and the server co-signs only after the security
layers you turned on have passed: a geo-fence, a voice print, a USB or Bluetooth device and platform
biometrics. $ARGUS launched on pump.fun and peaked at a **$1.0M** market cap.

> [!NOTE]
> The hosted API and website are offline, so the clients in this repository still point at servers
> that no longer answer. The wallet screens run locally; the vault, the security checks and swaps
> need an ARGUS API of your own. See [Run locally](#run-locally).

## How it works

<img src=".github/assets/how.svg" width="100%" alt="How ARGUS works: two keys, one vault; prove it's you; prove where you are; only then the server co-signs">

- **Master Key.** A normal Solana keypair, created or imported in the wallet, for everyday sends,
  receives and swaps.
- **Vault.** A [Squads V4](https://squads.so) multisig with a 2-of-2 threshold. Member one is your
  Master Key; member two is the ARGUS server, which signs only for proposals that pass verification.
- **Withdrawing.** The client creates a vault proposal and signs it, then asks the server to approve.
  The server checks the request against your settings and, if every enabled layer passes, signs as
  the second member. The client then executes the transaction on chain.
- **Security layers.**
  - **Geo-fence:** your location is captured when the vault is made and becomes the centre of a safe
    zone. The server measures each request's distance from it and refuses anything outside.
  - **Voice:** a recorded voice sample is compared with the one enrolled.
  - **USB or Bluetooth:** a device you registered must be connected or nearby.
  - **Platform biometrics:** WebAuthn, such as Windows Hello, Touch ID or an Android fingerprint.

So someone with your seed phrase still has to stand in your safe zone and pass every other layer
you turned on before the vault will move. Swaps go through Jupiter, and the wallet also has multiple
accounts, an address book and gift cards.

## Screens

<img src=".github/assets/screens.svg" width="100%" alt="ARGUS screens: the docs site, the five security layers, the architecture and the GeoVault extension">

## Run locally

You need Node.js 18 or newer.

**Chrome extension** (the main client, built with Plasmo)

```bash
git clone https://github.com/BastianMIllan/ARGUS.git
cd ARGUS/geo-vault/extension
npm install
npm run build
```

Open `chrome://extensions`, turn on Developer mode, choose **Load unpacked** and pick
`geo-vault/extension/build/chrome-mv3-prod`. `npm run dev` builds a version that reloads on change
into `build/chrome-mv3-dev`.

**Mobile web app** (Vite and React)

```bash
cd ARGUS/geo-vault-mobile
npm install
npm run dev
```

It serves on port 3000 and on your local network, so you can open it on a phone. On a desktop browser
it shows a "Mobile Only" page; use the browser's phone emulation to see the wallet there.

**Co-signer API** (Express, Prisma and PostgreSQL)

```bash
cd ARGUS/geo-vault/api
cp .env.example .env     # then fill in your own values
npm install
npx prisma db push
npm run dev
```

[`.env.example`](geo-vault/api/.env.example) lists every setting. Without `SERVER_SECRET_KEY` the API
makes a new co-signer key on every start, so set one before you create vaults. To use your API, replace
the old hosted addresses (`argus-api-gpcu.onrender.com` and `api.argus.foundation`) in the extension and
mobile code with yours.

## Repository layout

| Path | What it is |
| --- | --- |
| `geo-vault/extension` | The Chrome extension: wallet, vault and security-layer setup tabs |
| `geo-vault/api` | The co-signer API: verification, Squads approvals, swap and gift-card proxies |
| `geo-vault/geo_guard` | An Anchor program that approves Squads transactions on chain (an early prototype: its proof check is a stub) |
| `geo-vault-mobile` | The mobile web version of the wallet |
| `geo-vault-app` | An installable web version of the wallet (PWA) |
| `docs` | The documentation site (static HTML; open `docs/index.html`) |
| `interactive-tutorial` | A click-through tutorial with simulated data |
| `VERSIONS` | Feature-flag presets for the staged releases, from v1 (geo-fence) to v9 (everything) |
| `TECHNICAL_OVERVIEW.md` | The full architecture write-up |

---

<sub>Built by <a href="https://github.com/BastianMIllan">Bastian Milan</a> · <a href="https://x.com/Kvothe_Web3">@Kvothe_Web3</a></sub>
