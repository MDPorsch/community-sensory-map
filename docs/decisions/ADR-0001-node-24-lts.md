# ADR-0001: Pin Node 24 LTS

- **Status:** accepted · 30 Nov 2026
- **Context:** `AGENTS.md` requires a supported Node LTS, "22 or 24 after verifying Wrangler compatibility". Verified on 30 Nov 2026: Wrangler 4.169.1 declares `node >=22.12.0`; Node 24 (`v24.23.0`, "Krypton") is LTS; Node 26 (`v26.14.0`, "Lithium") also became LTS the same day. The developer machine has Node 26.8.1 installed.
- **Decision:** Pin Node **24** (`.node-version`, CI `setup-node`, `engines`). Local commands run under Node 24; Node 26 is not used because the mandate names 22/24 and a newer LTS has had no compatibility soak with this toolchain.
- **Consequences:** Revisit when the owner approves a move to Node 26; the change is one file plus CI. The pin is validated by CI, not only locally.
