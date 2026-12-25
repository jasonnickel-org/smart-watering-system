# Taproot - Product

What the app is today, for anyone about to change a screen or a flow. It records what the code and docs already settle; it is not a plan and not the owner's sign-off. Not covered here: ask. The look is in `DESIGN.md`, the risks in `SECURITY.md`. Line numbers are `main` at 8807755.

## What it is

A controller you run yourself that takes over scheduling for a Rachio sprinkler system (`README.md:5`). It wakes every hour (`deploy/taproot.timer:5`). Normal watering is decided between midnight and 1 am, hot-day cooling from March to October between 9 am and 9 pm except 1 to 4 pm (`src/config.js:171-184`, `src/core/rule-engine.js:357-373`); at other times it does nothing (`src/cli.js:316-319`). When the answer is water, it sends the command to Rachio, and it records why either way (`src/cli.js:404-476`).

## Who uses it

- One household, at home (`SECURITY.md:3`). There are no user accounts, only one optional shared password (`src/web/auth.js:16-28`).
- The code is public under MIT, so other people can set it up for their own yard (`README.md:341-346`, `GETTING_STARTED.md`).

## What each screen is for

| Screen | What it answers |
|---|---|
| Dashboard | Is it in Shadow or Live, what did it last decide and why, how wet is each zone, what has it used? Also where you water now, change mode or run a zone test (`src/web/pages.js:671-790`) |
| History | What did it decide over the last 24 hours, 48 hours or 7 days, and why? (`:792-837`) |
| Zones | What is each zone: type, sun, area, priority, soil? (`:839-849`, `zones.yaml:35-41`) |
| Charts | How do moisture, usage, decisions and weather trend? (`README.md:272`) |
| Settings, Guided Setup | Keys, location, access and mode, with a raw editor for the rest (`src/web/pages.js:851-904`) |
| Weekly Briefing, Satellite | Optional deeper looks, linked from the Dashboard and not in the main nav (`src/web/pages.js:781-788`, `src/web/html.js:70-76`) |

Outside the web UI: a static status page rewritten after scheduled runs that fall in a watering window (`src/cli.js:316-337`), a daily summary, a weekly briefing and alerts sent through a webhook (`src/notify.js`), optional Home Assistant publishing (`src/mqtt.js`), and the command line (`README.md:293-312`).

## Decisions already made

1. **Fixed rules decide, AI only explains.** AI never changes a watering decision (`README.md:7`). It is off without a key (`src/ai/advisor.js:35-37`).
2. **Watch first, then go live.** Setup writes Shadow mode on (`src/setup.js:252`): decisions are recorded, nothing is sent (`src/cli.js:438-444`). The command-line go-live looks for 7 decisions in the last 7 days (fewer only warns), refuses if there are none or if the Rachio key or zones are missing, and asks for a yes (`src/go-live.js:47-110`). The Dashboard button asks for a yes but does not run those checks (`src/web/pages.js:564`, `src/web/action-handlers.js:220-226`). A missing `SHADOW_MODE` setting means Live (`src/config.js:38`).
3. **Every decision has a reason, and is logged step by step as far as it gets:** decide, command, verify (`src/cli.js:401-476`). A skip stops at decide. Verify means Rachio accepted the command, not that water was seen to flow (`:465-467`).
4. **Local watering rules win** over scheduled, cooling and manual runs once turned on (`src/core/rule-engine.js:37-41`, `:142-146`, `src/cli.js:371-388`). They ship turned off (`restrictions.yaml:13`). The short zone test does not check them (`src/cli.js:281-291`).
5. **"Water now" is not "water no matter what".** It tries the normal decision first. Only if that says skip does it try again without the forecast, today's usage so far and the fertilizer hold; one run is still held to the gallon and cost cap (`src/cli.js:361-391`, `src/core/rule-engine.js:79-94`). It always stops for wind, recent rain, cold and local rules, and only waters zones that need it (`src/core/rule-engine.js:37-70`).
6. **Rain has the last word.** A live rain reading, when the station gives one, is checked just before any command and cancels it (`src/cli.js:425-436`).
7. **There is a daily limit.** The normal run stops at a gallon and a cost cap (`src/config.js:186-187`). Zones go in an order set by dryness, sun and the priority you give them, and any that does not fit waits; a zone is never cut short to fit (`src/core/rule-engine.js:72-94`, `:317-323`).
8. **Hot-day cooling is separate:** short runs on dry lawn zones only, never on drip (`src/core/rule-engine.js:173-193`).
9. **Moisture is an estimate and the Dashboard says so** (`src/web/pages.js:749`). Water Taproot commanded and the whole-house meter, when connected, are shown as two separate things (`:726-745`).
10. **When the weather station is down it keeps going** on a recent reading, then the forecast, then fixed defaults, and sends an alert as the outage gets longer (`src/weather.js:28-99`, `:186-219`).
11. **The dashboard stays on this machine** until the owner opens it up (`src/web.js:27`).

## What it does not do

- Run without Rachio's cloud, or open a valve itself (`README.md:161`).
- Send email itself. Messages go to a webhook; with none set, alerts are only logged and the summary is not sent (`src/notify.js:22-25`, `:58-61`).
- Measure soil. Moisture is worked out, not read from a sensor (`src/web/pages.js:749`).
- Apply its own tuning. It logs suggested corrections; the code that would apply them is never called (`src/core/tuning.js:156`, `:199`, `src/cli.js:329`), although `README.md:153` says it does.
- Read a flow meter. The storage exists, but nothing fills it (`src/db/state.js:312`, `CONTRIBUTING.md:41`).

`ROADMAP.md` is the original build plan, not a list of what works; check the code before relying on it.
