# Sources and methods

## Evidence

[Page checks](SOURCES-CHECK.csv) pair each ID with an official URL, the result of opening it, findings in our own words and a UTC review time. Multiple checks can share a page. An earlier successful open is recorded separately and says nothing about a particular date on a rolling page. A failed open supplies no evidence. [Publisher notes](terms.csv) contain short excerpts and observations, including the dates of earlier reviews. They do not determine the legal status of an individual notice.

- **Spain.** Origen de los datos: Ministerio de Transportes y Movilidad Sostenible. The [SAERCO order](https://cdn.transportes.gob.es/portal-web-transportes/aereo/huelga-servicios-minimos/56_26-12-01--resolucion_huelga_saerco_vi.pdf) and [OUTSMART order](https://cdn.transportes.gob.es/portal-web-transportes/aereo/huelga-servicios-minimos/2026/60_26-12-11%20--Resoluci%C3%B3n%20OUTSMART%20-SATE-MAD_vi.pdf) describe open-ended calls. The orders' service periods do not set an end date. SAERCO is split by time zone. El Hierro left the relevant operation in November. Madrid–Barajas uses the revised schedule effective 11 December.
- **Portugal.** [DGERT orders 81 and 83](https://www.dgert.gov.pt/servicos-minimos-despachos-ministeriais) cover cabin and ground crews. [CP](https://www.cp.pt/pt/detalhe-aviso/greve-17dezembro-1janeiro) gives disruption dates without exact hours. Lisbon Metro and two Porto Metro reports remain outside the dataset because the official pages could not be checked.
- **France.** [TCL](https://www.tcl.fr/information-voyageurs-mouvement-social) lists intermittent gaps on 30 and 31 December. The rolling page no longer describes the 29th. [Lignes d’Azur](https://www.lignesdazur.com/actualites/mouvement-social-adaptations-du-reseau-les-jeudi-31-decembre-et-vendredi-1er-janvier/) attributes the 31 December changes to industrial action. The 1 January holiday timetable is excluded.
- **United Kingdom.** [TfL](https://tfl.gov.uk/status-updates/strikes) identifies two suspensions and three separate February windows. [TransPennine Express](https://www.tpexpress.co.uk/travel-updates/strike-action) names the 27 December strike in its travel arrangements and describes the 31 December service.
- **Italy.** The [transport ministry register](https://scioperi.mit.gov.it/scioperi) and [strike authority](https://cgsse.it/calendario-scioperi?data_inizio=2027-01-01&data_fine=2027-01-31&attivo=1) were consulted for passenger-related calls already in the feed. Pages move. Use the date at the start of `source_locator` (DD/MM/YYYY), then match the operator, sector, hours, region or union given there. These details refer to the entry at review time, even if the feed later changes a date. The audit preserves the page seen at review. The three February modes have distinct dates in the same national USB notice. The national call for local transit does not identify participating cities.

The Spanish tower notice gives midnight on 17 April. We interpret that as local time at each airport. April daylight saving gives mainland Spain UTC+02 and the Canary Islands UTC+01. The winter hours in London use UTC+00.

## From notice to row

The starting material is Feivora's [public notice feed](https://esim.feivora.com/api/notice) and seven snapshots dated 25–30 December 2026. Three snapshots are from 25 December. There is no snapshot for 28 December. The earliest snapshot had one check later than its feed timestamp. Its later same-day replacements carry the same observation. Normal updates reject future checks.

1. Match strike language or a specific strike flag. Keep the compact [observation ledger](data/observations.json) across updates. It preserves earliest observation dates and previous dates, including records that have left the feed. No source body or raw notice text is stored.
2. Use exact URLs in [the source list](allow.json). The only pagination exception is a positive integer page number on the Italian register. Those historical feed links map to the register itself. A feed label alone cannot establish official status. Media or union reports require separate corroboration, as with CP, Nice and the suspended January Tube strike. Unreviewed notices go to [the review queue](excluded.csv). An unlisted link is represented by its host and a short fingerprint for matching to the original feed.
3. [Reviewed facts](review.json) bind observations to stable IDs. Distinct dates within one call get separate entries. A move uses the feed ID or an explicit prior start date. Without enough information to match a new date, review it before linking it. Keep the same ID when updating a binding. The feed supplies `chk` verbatim. Missing checks stay null. `reviewed_at` is a separate manual observation and can be later than `updated`.
4. Public data describes the latest accepted snapshot. An elapsed window becomes `ended` unless withdrawn, suspended or postponed. Times use local UTC offsets. Date ranges include the stated final day. The calendar uses an exclusive next day for all-day events and the published clock bounds for timed events. Withdrawn or deferred windows use calendar status `CANCELLED` and retain their distinct dataset status.

## Reproduction

Node.js 22.15 or newer is sufficient. No package installation is required.

```sh
node build.mjs
node chart.mjs
node --test test/*.test.mjs
```

The build above works offline with the bundled ledger. Tests also use Python 3 for the README example. To import a local JSON response, run `node build.mjs --file notice.json`. To check the feed once, run `node build.mjs --update`. The loader for an empty ledger accepts a directory of chronological snapshots via `--history`. It cannot replace an existing ledger.

The [scheduled workflow](.github/workflows/update.yml) runs at 06:17 and 18:17 UTC. Its data request goes to the notice feed without following redirects. No official website is polled. It stops before writing on failed requests, invalid responses, stale snapshots or a fall of more than 30% in total notices, strike notices, recognized official notices or published entries. Inspect a large legitimate change manually before accepting a new baseline.

The build redraws [chart.svg](chart.svg) from the accepted feed timestamp. Running `node chart.mjs` redraws just this file. The date axis starts on the UTC snapshot date and ends on the Sunday of the eighth full week. Each row uses inclusive local dates. Bars clip at the chart edges and the labels retain both dates. A bar does not imply a full-day closure. Calls without an end date, past windows, cancellations and postponements are omitted.

[chart.png](chart.png) is a separate submission copy of the 30 December 2026 snapshot. It was rendered from the SVG at its native 1600-pixel width in Chromium at 1×. The workflow leaves it unchanged.

## Provenance and licenses

Feivora created the summaries, record selection, code, tests and timeline design in [chart.mjs](chart.mjs). The [code license](LICENSE) is MIT. The [data license](LICENSE-DATA) applies CC BY 4.0 to our contributions, including the chart. The publisher excerpts in the source notes are attributed to their linked pages.

The SVG uses standard text and requests [Liberation Sans 2.1.5](https://github.com/liberation-fonts/liberation-fonts/releases/tag/2.1.5) with system sans-serif fallbacks. The submission image uses locally installed Liberation Sans Regular and Bold, copyright Google Corporation (2010) and Red Hat, Inc. (2012), under the [SIL Open Font License 1.1](https://openfontlicense.org/open-font-license-official-text/). No font files, external graphics, map data, music or official files are bundled. Local README previews use original styling and [markdown-it-py](https://github.com/executablebooks/markdown-it-py) (MIT), outside the build.

The workflow references [actions/checkout](https://github.com/actions/checkout/blob/de0fac2e4500dabe0009e67214ff5f5447ce83dd/LICENSE) under MIT. The generator uses built-in Node.js modules. Python examples use the standard library. The schema follows [JSON Schema 2020-12](https://json-schema.org/draft/2020-12/schema).
