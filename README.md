<div align="center">

# MetroBridge

### Real-time emergency bus bridging for metro breakdowns, built on Condense

When a metro line fails at peak hour, MetroBridge estimates how many commuters are stranded at each station,<br/>
decides whether replacement buses are worth sending, plans which buses to borrow without hurting busy routes,<br/>
and lets a transit controller approve the dispatch in one click, all as a live streaming pipeline on Condense.

![Condense](https://img.shields.io/badge/Built%20on-Condense-1d4ed8)
![Apache Kafka](https://img.shields.io/badge/Apache%20Kafka-streaming-231F20?logo=apachekafka)
![Python](https://img.shields.io/badge/Python-backend-3776AB?logo=python&logoColor=white)
![React](https://img.shields.io/badge/React-TypeScript-61DAFB?logo=react&logoColor=black)
![License: MIT](https://img.shields.io/badge/License-MIT-green)

**Team Glitch** (CFG-S3BJ) · Configure 2026: A Mobility Hackathon · Zeliot Condense × Bosch MPS

[Demo video](https://drive.google.com/file/d/1snMS7ZDeH-2DHKNoTW0utAdc063Zf34B/view?usp=sharing) · [Slides](https://docs.google.com/presentation/d/1zhMyrAIrxQ0KqTE6ZX5mgZm5Jc0zukfw/edit?usp=sharing&ouid=116748279182201553663&rtpof=true&sd=true) · [Architecture](#4-architecture) · [Setup](#9-setup-and-running-the-demo)

</div>

---

## Contents

1. [The problem](#1-the-problem)
2. [Our solution](#2-our-solution)
3. [What is simulated and what runs on Condense](#3-what-is-simulated-and-what-runs-on-condense)
4. [Architecture](#4-architecture)
5. [Kafka topics](#5-kafka-topics)
6. [The 11 processing stages](#6-the-11-processing-stages)
7. [Completed features](#7-completed-features)
8. [Tech stack](#8-tech-stack)
9. [Setup and running the demo](#9-setup-and-running-the-demo)
10. [From simulation to real deployment](#10-from-simulation-to-real-deployment)
11. [Future work](#11-future-work)
12. [Repository structure](#12-repository-structure)
13. [Team](#13-team)
14. [Sources](#14-sources)

---

## 1. The problem

When a metro line fails at peak hour, thousands of commuters are stranded within minutes. The bus response is slow, small and coordinated by phone, because no one can see in real time how many people are stuck where.

### The case MetroBridge is built around: Bengaluru, 23 June 2026

A train fault near Cubbon Park suspended Namma Metro's Purple Line between **MG Road and Magadi Road for nearly four hours** in the evening peak.

- Buses, autos and cabs ran short, and some stranded commuters rode home on **lorries and goods vehicles**.
- The bus operator ran **22 extra services**, carrying about **4,000** additional passengers.
- Namma Metro recorded **21 major technical disruptions** between January 2024 and June 2026.

<sub>Sources: Deccan Herald, The News Minute, Republic, OneIndia, Asianet Newsable. Full links in [Sources](#14-sources).</sub>

### Not just Bengaluru

| City | What happened |
|---|---|
| **Mumbai** | Metro Line 3 (Aqua Line) was disrupted twice in one morning on 22 May 2026, stranding commuters inside trains and stations amid overcrowding and little communication. It was the line's second major interruption that month |
| **Delhi** | Delhi Metro recorded its third technical snag in a week, with signalling failures causing long waits and overcrowding on the Yellow and Blue Lines |
| **Hyderabad** | A signalling failure halted the Blue Line (Nagole–Raidurg) for about two hours in the morning peak; passengers buying tickets were not told, leading to crowding at stations |

**The same pattern every time:** crowds build, information is missing, and people are left to find their own way home.

### The gap

In the first minutes of a disruption, the controller cannot see:

1. how many people are stuck at each station, and whether the queues are growing;
2. whether the fault will last long enough to justify sending buses at all;
3. which buses can be borrowed without stranding riders on busy routes;
4. where the shuttles are, which are late, and when to send them back.

---

## 2. Our solution

MetroBridge is a **control room for the transit controller** at the bus operator. It turns raw sensor data into a decision, a plan and live tracking, while the controller stays in charge.

| Step | What MetroBridge does |
|---|---|
| **Detect** | Reads the metro line status and works out which stations are cut off |
| **Estimate** | Turns ticket-gate counts into the number of people waiting at each station, how fast it is growing, and where they want to go |
| **Decide** | After 3 minutes of queue data: **deploy** buses, **standby**, or **no buses needed** (a fault under 20 minutes clears faster than buses can arrive) |
| **Plan** | Sizes four shuttle corridors from demand 15 minutes ahead, then picks buses: depot spares first, then buses on quiet routes or finishing a trip nearby, closest first. **Busy routes are never touched**; buses mid-trip and more than 40% full, or with stale GPS, are never used |
| **Approve** | The controller approves, edits or rejects the plan; the click travels through Kafka to dispatch the buses |
| **Track** | Live ETAs, delays and boardings; alerts for crowding, late buses and lost GPS; suggestions to move buses from a clearing corridor to a packed one |
| **Recover** | When the metro is restored, releases buses as queues clear and publishes an incident summary |

**Shuttle corridors in the demo (Purple Line, Bengaluru)**

| Corridor | Route | Who it carries |
|---|---|---|
| S1 | MG Road → KR Puram → Whitefield | The largest flow: people heading east |
| S2 | Indiranagar → MG Road → Majestic | East side into the centre, across the broken section |
| S3 | Majestic → Magadi Road | The western end |
| S4 | MG Road → KR Puram | Extra capacity on the busiest stretch |

---

## 3. What is simulated and what runs on Condense

> **The sensors are simulated. Everything computed from them runs live on Condense.**

| Simulated (the `simulator` connector) | Computed live on Condense |
|---|---|
| Ticket-gate entries and exits per station | Validation of every record |
| Bus GPS, speed, status and load | Affected stations and incident severity |
| Bus passenger counters | Stranded estimate, growth rate, waiting time |
| Metro line status and the fault (modelled on 23 June 2026) | Deploy / standby / no-action decision, with reasons |
| Depot stock | Bus trust, busy-route protection, corridor sizing, the plan |
| How buses drive once dispatched | Tracking, alerts, rebalancing, bus release, incident summary |

The simulator publishes only what a sensor would report: never crowd totals, decisions or plans. The dashboard does no pipeline logic; it draws what the Condense gateway sends and returns the controller's clicks.

---

## 4. Architecture

![MetroBridge architecture](docs/architecture.svg)

All five connectors are built from **one repository and one Dockerfile**; the `APP` variable selects each connector's role. Each one is deployed as its real Condense connector type.

| Connector | Type | Role |
|---|---|---|
| `simulator` | **Input** | Simulated sensors and buses (the data generator) |
| `demand-t` | **Transform** | Stranded estimate and deploy decision |
| `planner-t` | **Transform** | Bus pool, corridors, deployment plan, approvals |
| `operations-t` | **Transform** | Tracking, rebalancing, alerts, recovery |
| `gateway-o` | **Output** (Expose HTTPs) | WebSocket bridge to the dashboard |

![Condense pipeline canvas](docs/screenshots/condense-canvas.png)

---

## 5. Kafka topics

13 topics, all prefixed `glitch_` (our team's prefix).

| Flow | Topics |
|---|---|
| Sensor data, from the simulator | `metro-status` · `gate-counts` · `bus-telemetry` · `bus-status` · `boardings` · `depots` |
| Between stages | `demand` · `plans` · `dispatch` |
| To the dashboard | `ui-events` · `pipeline-stats` |
| From the dashboard | `controller-actions` · `demo-control` |

**Design choices**

- **Keyed by station or bus:** each station's and each bus's messages stay in order.
- **Ordered approvals:** `controller-actions` has a single partition and plans carry a version number, so a bus can never be booked twice and a stale approval is ignored.
- **Two-way streaming:** decisions, bus orders and demo controls flow back through Kafka, not around it.
- **Event time:** simulated time travels inside each message, so every rule works the same at 10× or 60× speed.

---

## 6. The 11 processing stages

Each stage reports live input and output counts. The dashboard's pipeline tab shows them, and clicking a stage reveals the JSON it received and produced.

| Connector | Stage | What it does |
|---|---|---|
| demand | `validate_trust` | Drops broken records: bad GPS, impossible speeds, unknown stations |
| demand | `affected_stations` | Finds cut-off stations and opens an incident |
| demand | `demand_windows` | Estimates people waiting; marks stations **building** (100+) or **critical** (30%+ of capacity) |
| demand | `deploy_decision` | Deploy / standby / none, after 3 minutes of data |
| planner | `bus_pool` | Rates every bus for trust (no GPS for 60 s → untrusted) and cost (busy routes → protected) |
| planner | `corridor_planner` | Sizes corridors from demand 15 minutes ahead, about 1 bus per 200 people |
| planner | `deployment_plan` | Picks buses (spares first, then closest low-cost buses); handles approve, edit and reject |
| operations | `shuttle_tracking` | ETAs, delays, boardings, passenger messages |
| operations | `rebalancer` | Suggests moving buses from a clearing corridor to a packed one |
| operations | `escalations` | Alerts for crowding, late buses (4+ min), lost GPS, uncovered stations |
| operations | `recovery` | Releases buses after the restore; writes the incident summary |

---

## 7. Completed features

| Area | Feature | Status |
|---|---|:---:|
| **Pipeline** | Five connectors with real types: 1 Input, 3 Transform, 1 Output | ✅ |
| | 13 Kafka topics and 11 processing stages with live metrics | ✅ |
| | Human approval through an ordered Kafka topic, with versioned plans | ✅ |
| | Two-way streaming: decisions flow back and simulated buses obey them | ✅ |
| | Public HTTPS WebSocket gateway with state replay for new viewers | ✅ |
| **Decisions** | Stranded estimate from gate counts, with growth rate and destinations | ✅ |
| | Deploy / standby / no-action decision with reasons | ✅ |
| | Correct "no buses" decision for a short glitch | ✅ |
| **Planning** | Bus plan across four corridors: depot spares first, then the closest low-cost buses | ✅ |
| | Busy routes protected; stale-GPS buses excluded | ✅ |
| | Edit and reject, followed by a revised plan | ✅ |
| **Live operation** | Shuttle tracking with ETAs, delays and boardings | ✅ |
| | Alerts for crowding, late buses, lost GPS and uncovered stations | ✅ |
| | Rebalancing suggestions with accept or dismiss | ✅ |
| | Recovery and incident summary | ✅ |
| | Passenger messages in English and Kannada | ✅ |
| **Dashboard** | Stations, Bengaluru map, plan review, live operation and summary views | ✅ |
| | Live pipeline view with the JSON from each stage | ✅ |
| | Event log, fleet table, demo controls and keyboard shortcuts | ✅ |

---

## 8. Tech stack

| Layer | Technology | Used for |
|---|---|---|
| Streaming | **Zeliot Condense** (managed Apache Kafka) | Running all five connectors and 13 topics |
| Backend | **Python**, confluent-kafka | Simulator and the three processing connectors |
| Gateway | **FastAPI** with WebSockets | Streaming results to the dashboard |
| Packaging | **Docker** | One image for all five connectors |
| Frontend | **React**, **TypeScript**, Vite, Tailwind CSS | Controller dashboard |
| Maps and charts | **Leaflet**, Recharts | Live map, queue charts |
| State and validation | Zustand, Zod | Dashboard state; checking every incoming message |
| Testing | pytest, Vitest, Playwright | 32 backend and 71 frontend tests, plus a contract test keeping both sides in sync |

---

## 9. Setup and running the demo

### Dependencies

- Python: `backend/requirements.txt`. The Docker image installs these offline from `backend/wheels/`, because the Condense build machine cannot reliably reach PyPI.
- Frontend: `frontend/package.json`.

### Configuration

Set on each Condense connector. Never commit the values; `.env.example` lists the names only.

| Variable | Purpose |
|---|---|
| `APP` | Role: `simulator`, `demand`, `planner`, `operations` or `gateway`. **Set it on every deploy**: the form pre-fills the application's default |
| `KAFKA_BOOTSTRAP` · `KAFKA_USERNAME` · `KAFKA_PASSWORD` | Kafka connection (password as type *Password*) |
| `TOPIC_PREFIX` | Topic and consumer-group prefix (`glitch_`) |
| `PORT` | Gateway port: `8080`, the same as the connector's HTTPS port number |
| `SIM_SPEED` · `SIM_SEED` · `SCENARIO` | Optional: speed (default 10), random seed (default 2026), starting scenario |

### Deploy on Condense

1. **Create the topics** (runs on a laptop): copy `.env.example` to `.env` and fill in the Kafka settings, then
   ```bash
   cd backend && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
   .venv/bin/python scripts/create_topics.py
   ```
2. **Create three Python applications:** `metrobridge` (Input), `metrobridge transform` (Transform), `metrobridge output` (Output, with Expose HTTPs on). In each editor terminal, clone this repository and **Publish** with a unique Docker image name and a version ending in a number (for example `1.2.1`). On the Output app, set the HTTPS port to `8080`.
3. **Deploy five connectors**, setting `APP` on each: `simulator` from the Input app; `demand`, `planner` and `operations` from the Transform app; `gateway` from the Output app.
4. **Start the dashboard** against the gateway's public URL (on the `gateway-o` connector: **Edit → Ingress Path**):
   ```bash
   cd frontend && npm install
   VITE_DATA_SOURCE=live VITE_WS_URL=wss://<gateway-url>/ws npm run dev
   ```

### Data generator

The `simulator` connector (`backend/metrobridge/simulator/`) generates all input data from a world model of **8 stations, 24 buses, 5 routes and 3 depots**, with scripted scenarios in `scenarios.py`: a normal evening, the main disruption and a short glitch, plus four short demo scenarios (busy-route protection, stale bus, rebalance and recovery).

### Reproduce the demo

1. Click **Disruption** and set the speed to **30×**. At 18:30 (simulated), the Purple Line is suspended between Magadi Road and MG Road.
2. Watch stranded estimates grow. At about 18:33, Condense decides **DEPLOY BUSES** and proposes plan **PLN-1**. The clock slows to **1×** while the plan waits for approval; this is intentional, so the controller can read it.
3. Click **Approve plan** (or press `A`). Buses drive to their corridors; alerts and a rebalance suggestion follow.
4. Click **Simulate metro restored → recovery**. Buses are released and the incident summary appears.
5. Click **Glitch**: a short fault, and Condense decides **no buses needed**.


### Running the tests

```bash
cd backend && python -m pytest -q    # 32 backend tests
cd frontend && npm test              # 71 frontend tests
```

---

## 10. From simulation to real deployment

Only the simulator would be replaced. The pipeline already consumes data in the shape real devices produce.

| Simulated today | Real-world source |
|---|---|
| Bus GPS and speed | BMTC buses already carry GPS trackers; AIS-140 makes location tracking mandatory for public transport vehicles in India |
| Ticket-gate entries and exits | Namma Metro's automatic fare-collection gates |
| Metro line status | BMRCL operations control |
| `dispatch` orders to simulated buses | A real dispatch channel to depots and drivers |

---

## 11. Future work

- Connect real feeds (BMTC GPS, metro gate counts, line status) in place of the simulator
- Tune corridors and thresholds from historical incident data
- Size corridors from the live destination data the pipeline already computes
- Durable state, separate runs per incident, login and roles for controllers
- Send passenger messages to station screens and the bus operator's app
- Extend to all metro lines, other cities, and planned maintenance closures

---

## 12. Repository structure

```
backend/
├── Dockerfile               one image for all five connectors
├── requirements.txt         Python dependencies
├── wheels/                  bundled packages for the offline build
├── scripts/                 topic creation, wheel download
├── metrobridge/
│   ├── common/              config, Kafka client, message envelope, topics, corridors
│   ├── data/                stations, buses, routes, depots
│   ├── simulator/           world model and scenarios (data generator)
│   ├── demand/              stranded estimate and deploy decision
│   ├── planner/             bus pool, corridors, deployment plan
│   ├── operations/          tracking, rebalancing, alerts, recovery
│   └── gateway/             WebSocket bridge
└── tests/                   pytest suites
frontend/
├── src/components/          dashboard UI
├── src/lib/stream/          live WebSocket connection
├── src/types/contracts.ts   message contract shared with the backend tests
└── e2e/                     Playwright tests
docs/                        architecture diagrams, screenshots
.env.example                 configuration names, no values
LICENSE                      MIT
```

---

## 13. Team

**Team Glitch** (CFG-S3BJ): second-year B.Tech Computer Science and Engineering students at Manipur Technical University (MTU), Imphal.

| Member | Role | Links |
|---|---|---|
| **Chongtham Allen** (team leader) | Backend and Condense pipeline | [GitHub](https://github.com/Allenchongtham) · [LinkedIn](https://www.linkedin.com/in/chongtham-allen-7057303b5/) |
| **James Khuraijam** | Frontend: controller dashboard | [GitHub](https://github.com/jameskhuraijam63-dotcom) · [LinkedIn](https://www.linkedin.com/in/james-khuraijam-8953813ab/) |

---

## 14. Sources

**Bengaluru, 23 June 2026**
- [Services suspended between MG Road and Magadi Road after snag at Cubbon Park](https://deccanherald.com/india/karnataka/bengaluru/namma-metro-services-suspended-between-mg-road-and-magadi-road-after-technical-snag-in-train-at-cubbon-park-station-4049635), Deccan Herald
- [Purple Line disruption causes chaos during rush hour](https://www.thenewsminute.com/karnataka/namma-metro-purple-line-disruption-causes-chaos-during-bengaluru-rush-hour), The News Minute
- [Services resume after nearly four-hour disruption](https://www.republicworld.com/india/bengaluru-namma-metro-purple-line-services-resume-after-technical-snag-triggers-commuter-chaos-2026-06-24-129620), Republic
- [Stranded commuters seen hitching lorry rides](https://www.oneindia.com/bengaluru/namma-metro-purple-line-back-to-normal-after-breakdown-stranded-commuters-seen-hitching-lorry-rides-8127935.html), OneIndia
- [Disruption highlights gaps in bus operations](https://www.deccanherald.com/india/karnataka/bengaluru/bengaluru-metro-disruption-highlights-brazen-auto-sector-gaps-in-bus-ops-4051336), Deccan Herald
- [21 major technical disruptions in three years](https://newsable.asianetnews.com/karnataka-news/bengaluru-namma-metro-records-21-major-technical-disruptions-three-years-articleshow-ewxu0wc), Asianet Newsable

**Other Indian cities**
- [Mumbai: underground Metro disrupted twice; commuters face ordeal](https://theprint.in/india/technical-snag-disrupts-underground-metro-services-in-mumbai-twice-commuters-face-ordeal-in-tunnel/2938999/), ThePrint (PTI), 22 May 2026
- [Mumbai: second such incident in a month](https://www.indiatvnews.com/maharashtra/mumbai-underground-metro-services-disrupted-due-to-technical-snag-second-such-incident-in-a-month-2026-05-22-1042046), India TV
- [Delhi: third technical snag in a week](https://www.business-standard.com/india-news/delhi-metro-sees-third-snag-in-week-as-signalling-issues-cause-heavy-delays-125090101396_1.html), Business Standard
- [Hyderabad: 2-hour Metro snag hits travellers](https://www.deccanchronicle.com/southern-states/telangana/hyderabad-metro-services-disrupted-due-to-technical-glitch-1857406), Deccan Chronicle

**Real-world data sources**
- [Namma Metro](https://en.wikipedia.org/wiki/Namma_Metro) · [BMTC](https://en.wikipedia.org/wiki/Bangalore_Metropolitan_Transport_Corporation) · [AIS-140](https://en.wikipedia.org/wiki/Automotive_Industry_Standard_140), Wikipedia

---

<div align="center">

Released under the [MIT Licence](LICENSE) · Built for Configure 2026 by Team Glitch

</div>