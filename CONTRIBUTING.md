# Corrections and additions

Open an issue or propose a change. Include a direct public link from the operator, a government body or a regulator. A news article, union post or search snippet alone is insufficient.

- For an error, give the entry ID, the disputed field, the correction and where to find it on the official page.
- For a new strike, give the service, country, cities or area, local dates and time zone. List published hours, current status and any dates it replaces.
- For a withdrawal or delay, identify the previous entry and the announcement that changed it. Keep the ID.

Write a short factual summary in your own words. Leave out personal information, copied notices, logos and attachments. A holiday timetable, construction project or technical failure is outside the dataset.

## Maintainers

1. Read the official notice. Check for a newer correction, local time, dates, status and the affected service. Log the URL, result, findings and UTC review time in [SOURCES-CHECK.csv](SOURCES-CHECK.csv). Quote every cell. Record a failed open separately.
2. Check publisher terms and crawler rules. Add brief observations to [terms.csv](terms.csv) and the precise URL and publisher to [allow.json](allow.json). General information pages have `evidence: false`.
3. Find the feed key in [excluded.csv](excluded.csv) or [observations](data/observations.json). Bind it to a permanent ID in [review.json](review.json). Record separate windows separately. Use `independent` for a specific notice independently corroborated on an official page. Apply a reviewed override when the feeder dates are display bounds. Never edit generated rows directly.
4. For Italy's ministry register, use the unpaginated URL in the audit and `it1` in the review. Start `source_locator` with the reviewed local date (DD/MM/YYYY) and add identifying details from the notice. Leave the field out of the review if a source needs no lookup.
5. Run `node build.mjs`, then `node --test test/*.test.mjs` with Node.js 22.15+ and Python 3. Check the README, timeline, source audit, excluded list and calendar diff. Document substantive changes in [CHANGELOG.md](CHANGELOG.md).

Review is manual. Never fetch official sites from the update job.
