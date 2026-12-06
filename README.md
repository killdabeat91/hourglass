# Hourglass — Programmable Vesting Curves on Gno.land

**Hourglass** is a trustless native `ugnot` payment streaming and programmable vesting vault built for **Gno.land (`onyx-1`)**.

- **Live Web UI:** https://killdabeat91.github.io/hourglass/
- **Live `gnoweb` Realm:** https://onyx.testnets.gno.land/r/g163vla4kt6wd2aghv0qwyazjuvtw30npuy92yk7/hourglass
- **On-Chain SVG Gallery:** https://onyx.testnets.gno.land/r/g163vla4kt6wd2aghv0qwyazjuvtw30npuy92yk7/hourglass:curves
- **Reusable Pure Package:** https://onyx.testnets.gno.land/p/g163vla4kt6wd2aghv0qwyazjuvtw30npuy92yk7/curves

While standard vesting contracts only support straight-line linear unlocks, Hourglass separates a reusable, zero-float, overflow-safe curve math + SVG rendering library (`p/.../curves`) from a solvent streaming vault realm (`r/.../hourglass`) and pairs it with an interactive Web dApp (`web/`).

---

## Key Features

### 1. Four Programmable Unlock Shapes (`p/.../curves`)
All curve math is **100% deterministic integer arithmetic** (`math/bits` 128-bit & 192-bit division — zero floating-point non-determinism, zero overflow up to `math.MaxInt64` over 100-year schedules, and zero dust loss at completion):

| Shape | Formula | Ideal Use Case |
| :--- | :--- | :--- |
| **`linear`** | $f(t) = t$ | Continuous contributor payroll & steady DAO streams |
| **`stepped`** | $f(t) = \lfloor t \cdot N \rfloor / N$ (`2..120` tranches) | Monthly or quarterly milestone-style tranche unlocks |
| **`backloaded`** | $f(t) = t^2$ | Founder & core contributor retention (accelerates near end) |
| **`frontloaded`** | $f(t) = 1 - (1 - t)^2$ | Ecosystem grants & onboarding stipends (faster early liquidity) |

Every schedule also supports an optional **Cliff Lock** (`Cliff` timestamp), **Irrevocable Grant** vs **Cancelable Payroll** mode, **Recipient Transfer**, and sender **Top-Up**.

### 2. Dual-Layer UI (`gnoweb` Native + Companion Web dApp)
- **Native `gnoweb` UI (`Render(path)`):**
  - On-chain vector vesting curves rendered directly via `gno.land/p/nt/svg/v0` as safe `data:image/svg+xml;base64,...` Markdown images.
  - Interactive `<gno-columns>`, `<gno-button>` (`p/moul/txlink/v0`), `<gno-form exec="CreateStream">`, `<gno-details>`, and routed views via `p/nt/mux/v0` (`/`, `:stream/{id}`, `:curves`, `:address/{addr}`).
  - Live **Vault Solvency Check** comparing live `banker.NewReadonlyBanker()` balance against tracked liability (`totalDeposited - totalWithdrawn - totalRefunded`).
- **Companion Web UI (`web/`):**
  - Built with **React 19 + TypeScript + Vite + Tailwind CSS v4 + Recharts + Lucide**.
  - Queries live on-chain JSON directly from `https://rpc.onyx.testnets.gno.land` via ABCI `vm/qeval` (`GetOverviewJSON`, `ListStreamsJSON`, `GetStreamJSON`) — zero backend required.
  - **Curve Studio** for designing and simulating unlock curves in real time, **Compare Shapes** 4-curve timeline scrubber, live ticking claimable balances, **Adena Wallet** integration (`AddEstablish` + `DoContract`), and 1-click `gnokey` CLI command generation.

### 3. Gno `v1.8.1` (`onyx-1`) Security Architecture
- **Interrealm Crossing & Phantom-Envelope Guard:** `CreateStream` and `TopUp` require `cur.Previous().IsUserCall()` before reading `unsafe.OriginSend()`, preventing cross-realm MITM phantom-envelope attacks.
- **Checks-Effects-Interactions + Pull-over-Push:** On `Cancel`, strictly unvested `ugnot` (`Total - VestedAt(now)`) is refunded to the sender while all vested funds remain safely locked for the recipient to pull via `Withdraw`.
- **Single-Denom Validation:** Rejects empty or non-`ugnot` sends so stray coins are never trapped.
- **Markdown & SVG XSS Hygiene:** All user-supplied labels are sanitized with `gno.land/p/nt/markdown/sanitize/v0` (in Markdown tables/headings) and rune-truncated + XML-escaped before SVG emission.
- **Event Emissions:** Structured `chain.Emit` events (`StreamCreated`, `StreamWithdrawn`, `StreamCanceled`, `StreamTransferred`, `StreamToppedUp`).

---

## Repository Structure

```text
.
├── gnowork.toml
├── contracts/
│   ├── p/curves/          # Reusable pure curve math (128/192-bit) + p/nt/svg/v0 chart renderer
│   └── r/hourglass/       # Stateful streaming vault realm, JSON query API, gnoweb Render()
├── web/                   # React + Vite + Tailwind + Recharts + Adena Wallet companion UI
└── scripts/               # PowerShell helpers for deployer config, onyx-1 deploy, and seeding
```

---

## Running Locally

### 1. Run Gno Linter & Unit Tests (19 tests covering math, solvency, security, and rendering)
```bash
gno lint ./contracts/p/curves ./contracts/r/hourglass
gno test -v ./contracts/p/curves ./contracts/r/hourglass
```

### 2. Run the Companion Web UI
```bash
cd web
pnpm install
pnpm dev
```
Build static production bundle (deployable to GitHub Pages / Vercel / Cloudflare Pages):
```bash
cd web
pnpm build
```

---

## Deploying to `onyx-1` Testnet

1. Create or recover a key with `gnokey` (built from `gnolang/gno` tag `v1.8.1`) and fund it at the official faucet (`https://onyx.testnets.gno.land/faucet`):
   ```powershell
   gnokey add hourglass_onyx
   ```
2. Configure package and realm paths for your `g1...` address:
   ```powershell
   .\scripts\configure-deployer.ps1 -Address g1YOUR_ADDRESS_HERE
   ```
3. Deploy `p/<addr>/curves` and `r/<addr>/hourglass` to `onyx-1`:
   ```powershell
   .\scripts\deploy-onyx.ps1 -KeyName hourglass_onyx
   ```
4. Seed 4 live demo streams (Linear + Cliff, Stepped, Backloaded, Frontloaded):
   ```powershell
   .\scripts\seed-onyx.ps1 -KeyName hourglass_onyx -Recipient g1RECIPIENT_ADDRESS
   ```

---

## Live `onyx-1` Deployment Links

- **Companion Web UI (GitHub Pages):** https://killdabeat91.github.io/hourglass/
- **Testnet Network:** `onyx-1` (`https://rpc.onyx.testnets.gno.land:443`)
- **Pure Package (`curves`, deployed at block `#1668264`):** https://onyx.testnets.gno.land/p/g163vla4kt6wd2aghv0qwyazjuvtw30npuy92yk7/curves
- **Vault Realm (`hourglass`, deployed at block `#1668268`):** https://onyx.testnets.gno.land/r/g163vla4kt6wd2aghv0qwyazjuvtw30npuy92yk7/hourglass
- **On-Chain SVG Curve Gallery:** https://onyx.testnets.gno.land/r/g163vla4kt6wd2aghv0qwyazjuvtw30npuy92yk7/hourglass:curves
- **Live On-Chain Activity:** Live streams covering all 4 programmable curve shapes (`Linear + Cliff`, `Stepped 6-tranche`, `Backloaded t²`, `Frontloaded Irrevocable Grant`) verified solvent on-chain (`vaultBalance == trackedLiability`).
