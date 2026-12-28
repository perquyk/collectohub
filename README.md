# CollectoHub

Self-hosted retro game collectiebeheer met focus op **per-component CIB- & taaltracking**, **Purist upgrade-doelen**, **Product ID lookup**, **richtprijzen**, **wishlist**, **multi-user accounts** en **lokale JSON-backups**.

## Belangrijkste functies
- **Per-component tracking (CIB & Taal)**: Houd per onderdeel (Disc/Cartridge, Jewel Case/Doos, Front Cover, Back Inlay, Handleiding, Inserts) exact de aanwezigheid (`Aanwezig` / `Ontbreekt` / `Repro` / `Beschadigd`), taal (`EN`, `NL`, `FR`, `DE`, `ES`, `IT`, `JP`, `Multilang` met losse taalselectie) en conditie bij.
- **Purist-doel & Upgrades-lijst**: Stel bv. `EN + CIB` in als doel. Bij een Franstalige *Digimon World 2003* (`SLES-03936`) waarvan de disc multilang is (bevat EN) maar de cover FR is en het boekje ontbreekt, herkent CollectoHub automatisch dat de disc al OK is en zet het exact op je upgrade-lijst: *zoek EN handleiding* + *vervang FR cover door EN*.
- **Pre-Buy Check & Redump / No-Intro Sync**: Synchroniseer met 1 klik de openbare Redump & No-Intro databases (PS1–PS3, PSP, NES, SNES, N64, GameCube, Wii, Switch, handhelds, Sega/Xbox) naar je lokale SQLite-database en zie vóór aankoop direct of een disc **Multi-5 / Multi-3 / Single-lang** is, hoeveel discs erbij horen en of er bekende demo-/bonus-discs zijn.
- **Barcode Scanner (Camera + Foto van zoekertje) & Smartphone PWA**: Scan een EAN-13/UPC-A barcode achteraan de doos met je gsm-camera óf laad een screenshot/foto van een Vinted/2dehands-zoekertje (werkt óók over plain HTTP op je Proxmox LAN!). Installeerbaar op je smartphone (*Zet op beginscherm*) met vaste bottom-navigation.
- **Product ID Lookup**: Herkent direct PlayStation (`SLES`/`SCES`/`SLUS`/`BLES`/`ULES`/...), Nintendo Home & Handheld (`NES`/`SNSP`/`NUS`/`DOL`/`RVL`/`HAC`/`DMG`/`AGB`/... inclusief landcodes zoals `-UKV`, `-FRA`, `-HOL`, `-NOE`, `-EUR`) en Sega codes, toont verwachte CIB-componenten, lokale catalogusmatches, gratis cover art (met lokale caching op je server) en 1-klik links naar Redump, PSXDataCenter, GameTDB, MobyGames, PriceCharting, eBay Sold en Vinted.
- **Richtprijzen & Wishlist**: Houd betaalde prijs vs. richtwaarde (Loose / CIB / Nieuw) bij, importeer batch-richtprijzen via CSV (bv. PriceCharting export) of koppel optioneel een PriceCharting / IGDB API-sleutel in Instellingen.
- **Multi-user & Lokale JSON-backups**: Eerste account wordt automatisch Admin en kan gebruikers aanmaken of uitnodigingslinks genereren. Elke gebruiker heeft een eigen collectie/wishlist en kan op elk moment een volledige JSON-backup exporteren of terugzetten (`Merge` of `Replace`).

---

## Development workflow (Buildminuten sparen!)
Alle ontwikkeling gebeurt op de `dev`-branch (of feature branches).
De GitHub Action `.github/workflows/docker-publish.yml` triggert **enkel op een push/merge naar `main`** (en negeert `.md`-wijzigingen), zodat gratis GitHub Actions buildminuten niet verspild worden tijdens development.

### Lokaal ontwikkelen
```bash
npm install
npm run dev
# Frontend: http://localhost:5173 (proxied /api naar http://localhost:3000)
```

---

## Deployment op Proxmox (aparte LXC container + Docker + Watchtower)

1. **Maak een Ubuntu/Debian LXC aan in Proxmox**:
   - Zet bij *Options → Features* **`nesting=1`** (en indien nodig `keyctl=1`) aan zodat Docker in de LXC draait.
   - 1 vCPU, 512MB–1GB RAM en 8GB disk zijn ruim voldoende.

2. **Installeer Docker & Docker Compose in de LXC**:
   ```bash
   curl -fsSL https://get.docker.com | sh
   ```

3. **Zet `docker-compose.yml` klaar in bv. `/opt/collectohub`**:
   ```bash
   mkdir -p /opt/collectohub/data
   # Kopieer docker-compose.yml naar /opt/collectohub/docker-compose.yml
   cd /opt/collectohub
   docker compose up -d
   ```

4. **Open CollectoHub** (zonder Nginx Proxy Manager):
   - Ga naar `http://<LXC-IP>:3000`
   - Maak bij het eerste bezoek je **Admin-account** aan.

5. **Automatische updates via Watchtower**:
   - Zodra je wijzigingen van `dev` naar `main` mergt, bouwt GitHub Actions automatisch `ghcr.io/perquyk/collectohub:latest`.
   - Watchtower controleert elke 5 minuten en werkt de container automatisch bij (en ruimt oude images op).
   - *Tip voor private repos*: als de GitHub repo of het GHCR-pakket privé staat, voer dan eenmalig `echo <GITHUB_PAT> | docker login ghcr.io -u perquyk --password-stdin` uit in je LXC en uncomment de `/root/.docker/config.json:/config.json:ro` regel bij `watchtower` in `docker-compose.yml`. Of zet de GHCR package visibility op *Public*.
