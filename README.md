# European transport strikes

CSV, JSON and calendar files of strikes on selected European trains, flights and city transport. Free to use in travel tools. Every entry links to the official notice.

<!-- snapshot -->
**24 entries in 5 countries** (France, Italy, Portugal, Spain, UK) as of 2026-12-31. Collection started on 25 December 2026. **This is not a complete list.**
<!-- /snapshot -->

Dates and status of listed strikes refresh twice a day. New strikes are added by hand after we check the official page.

<!-- freshness -->
Last strike check: **31 Dec 2026, 09:03 UTC**
<!-- /freshness -->

<img src="chart.svg" width="590" alt="European transport strike dates by place and service. Filled bars show scheduled strikes and crossed outlines show suspensions. Strikes without an end date are omitted.">

## Current and upcoming strikes

Check with the operator before you travel.

<!-- sample -->
| Local dates | Confirmed strikes |
| --- | --- |
| 30–31 Dec | [Lyon · TCL](https://www.tcl.fr/information-voyageurs-mouvement-social) |
| 30 Dec–3 Jan | [Portugal · easyJet](https://www.dgert.gov.pt/wp-content/uploads/2026/12/Despacho_conjunto-81_2026_-EasyJet_SNPVAC.pdf) |
| 31 Dec | [Nice · Lignes d’Azur](https://www.lignesdazur.com/actualites/mouvement-social-adaptations-du-reseau-les-jeudi-31-decembre-et-vendredi-1er-janvier/) |
| 31 Dec | [UK · TransPennine](https://www.tpexpress.co.uk/travel-updates/strike-action) |
| 31 Dec–1 Jan | [Portugal · CP](https://www.cp.pt/pt/detalhe-aviso/greve-17dezembro-1janeiro) |
<!-- /sample -->

[Download CSV](data/strikes.csv) · [JSON](data/strikes.json) · [Calendar](calendar/europe.ics) · [Source checks](SOURCES-CHECK.csv)

<!-- details -->
<details>
<summary>What changes on these services</summary>

- **Lyon · TCL** — Intermittent gaps include noon to 14:00 on line A. Line C repairs are separate.
- **Portugal · easyJet** — Cabin crew action spans five days. Minimum flights include routes serving Madeira.
- **Nice · Lignes d’Azur** — Trams run a Sunday timetable and many buses a Saturday one. Lines 22, 52, 59, 68, 69 and EXP4 change from 07:00 to 08:00 and 16:00 to 17:00.
- **UK · TransPennine Express** — Fewer trains run between Edinburgh and Manchester Airport. Services to Preston and Carlisle are limited.
- **Portugal · Comboios de Portugal** — Drivers’ action may affect all CP services. The operator also flags spillover on adjacent days.

</details>
<!-- /details -->

## Why this exists

Transport ministries and operators across Europe publish strike notices on separate websites in different languages. This table brings the dates and official links together so a travel tool, or a traveller, can check a trip across borders.

## Two-line examples

Use Python 3 or save the JavaScript as an `.mjs` file and run it with Node.js 22.15+. Both read the same UTF-8 CSV without extra packages.

**Python** · List Italian rail start dates, including past dates.

```python
import csv, urllib.request as web
print([r['start_date'] for r in csv.DictReader(map(bytes.decode, web.urlopen('https://raw.githubusercontent.com/feivora/europe-transport-strikes/main/data/strikes.csv'))) if r['country']=='IT' and r['mode']=='rail'])
```

<!-- python-output -->
```text
['2027-01-10', '2027-01-19', '2027-01-22', '2027-02-01', '2027-02-12']
```
<!-- /python-output -->

**JavaScript** · Count Italian entries. Each line starts with a two-letter country code.

```js
const csv = await (await fetch('https://raw.githubusercontent.com/feivora/europe-transport-strikes/main/data/strikes.csv')).text()
console.log(csv.split(/\r?\n/).filter(line => line.startsWith('IT,')).length)
```

<!-- js-output -->
```text
9
```
<!-- /js-output -->

## Reading a row

One row covers one action window and geographic scope. Separate dates or time zones can produce several rows for one dispute. Repeating open-ended schedules stay together. The downloads include open-ended calls, withdrawals and past dates.

| Field | Meaning |
| --- | --- |
| `id`, `country` | Stable key, ISO two-letter country code |
| `service`, `mode`, `scope`, `cities` | Company or sector, transport type, area and selected cities. A national call can have no listed cities. |
| `start_date`, `end_date` | Inclusive local dates. A blank end means open-ended. |
| `start_at`, `end_at`, `timezone` | Published hours with offsets where known, plus the IANA time zone. Missing hours do not imply a full-day closure. |
| `status`, `previous_dates` | Current state and superseded start dates. A new date keeps the same ID. |
| `summary` | What the notice covers, in plain English |
| `publisher`, `source_url` | Official body and its original page |
| `source_locator` | How to find the reviewed entry in Italy’s [register](https://scioperi.mit.gov.it/scioperi) by date (DD/MM/YYYY), company, union, area or sector. Blank in CSV and null in JSON when unnecessary. |
| `first_seen` | Earliest available snapshot containing this action, in UTC |
| `checked_at`, `reviewed_at`, `source_check` | Feed check, separate page review and whether the feed has changed since review. Some withdrawn notices have no feed timestamp. |

An **announced** call may lack local confirmation. **Confirmed** means an official notice describes the action. Neither predicts a particular cancellation. **Suspended**, **postponed** and **cancelled** dates are inactive. **Ended** means the window has passed, without implying how much service was lost.

CSV lists use semicolons. JSON lists are arrays. The [schema](data/schema.json) defines every field, including the earliest snapshot date. The calendar uses local dates or UTC instants. Open-ended tower strikes have start markers. Madrid's recurring stoppages use local time and take one calendar event per time slot, so the calendar has more events than the table has rows.

## Coverage and updates

### How entries are chosen

We start from the strike notices we already track for travelers. A strike is listed when it affects passenger trains, flights or city transport and we can open a notice from the operator, a ministry or a regulator. The five countries are simply where strikes in that feed have passed this check since 25 December 2026. They are not a ranking, and we have not searched every operator.

We leave out reports backed only by media or unions, and strikes whose official page we could not open. Both go to the [review list](excluded.csv) with the reason.

### What is covered now

The chart starts on the feed date and runs through eight full Monday–Sunday weeks. Each bar covers the local dates in view. Filled bars include announced and confirmed calls. Crossed outlines show suspended calls. The table previews up to five scheduled entries with end dates.

- **Spain** — SAERCO towers and OUTSMART at Madrid–Barajas.
- **Portugal** — CP, easyJet and Ryanair/Groundlink.
- **France** — TCL in Lyon and Lignes d’Azur in Nice.
- **United Kingdom** — TransPennine Express and London Underground.
- **Italy** — selected national calls, RFI and ENAV. City participation can vary.

Germany, Belgium, Ireland and many operators in the listed countries are absent. **A missing entry does not imply normal service.** Holiday timetables, works, accidents and unsupported reports are excluded.

A [scheduled job](.github/workflows/update.yml) reads our [notice feed](https://esim.feivora.com/api/notice) at about 06:17 and 18:17 UTC. It only updates strikes already listed. New ones wait in the [review list](excluded.csv) for a manual check, so they can appear later. Ended strikes stay in the files. There is no history before 25 December 2026. If no strike notice has been checked for more than three days, a warning appears at the top of this page.

Built with help from Claude Code and Codex, which also helped read the official notices. Rolling pages can change. See [sources and methods](SOURCES.md) or [report a correction](CONTRIBUTING.md).

## Credit and licenses

Credit the data as: *European transport strikes, Feivora eSIM, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)*, with a link to this repository, the date of the data and any changes you made.

[Data and chart](LICENSE-DATA) · CC BY 4.0 for our contributions. [Code](LICENSE) · MIT.

Maintained by [Feivora eSIM](https://esim.feivora.com/en/europe-strike-calendar/).
