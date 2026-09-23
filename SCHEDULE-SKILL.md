# Pentest Panel — Schedule JSON spec

Give this file to another AI along with a statement of work, kickoff email, or test plan. That AI should return a single JSON document that imports into Pentest Panel’s Schedule tab.

## Prompt to paste into another AI

Copy everything between the lines:

---

You are producing a schedule for Pentest Panel. Output a single JSON object, no prose before or after it.

Rules:
- `"format"` must be `"pentest-panel-schedule"` and `"version"` must be `1`.
- Prefer **day offsets** from kickoff, not calendar dates, so the same file can be reused on another engagement. Kickoff is offset `0`.
- Dates that you do emit must be `YYYY-MM-DD`.
- `duration_days` is inclusive: `1` is a single day, `3` is kickoff through two days later.
- Task `status` must be one of: `planned`, `in_progress`, `blocked`, `done`, `skipped`. Default to `planned` unless the source document says otherwise.
- `phase` is free text. Prefer these when they fit: `Planning & Scoping`, `Reconnaissance`, `Initial Access`, `Lateral Movement`, `Privilege Escalation`, `Exfiltration`, `Reporting`. Invent a short phase name rather than forcing a poor fit.
- `assignees` is an array of usernames (or display names) as they appear on the team. Omit the field if the source does not name people. Never invent names.
- `title` is required and should be short. Put detail in `description`.
- Every task should have a `start_offset`. Set `end_offset` or `duration_days` when it spans more than one day.
- Do not schedule work on dates the source marks out of scope (blackout days, weekends if they said so). Offsets are still calendar days, not business days: Friday = 4 and Monday = 7 when kickoff is Monday.
- Cap the file at 200 tasks. Merge tiny checklist items into one task rather than exploding the chart.
- If the source gives a start and end for the whole test, set document-level `start_date` / `end_date` and `duration_days`. If it only gives a length (“two-week internal”), set `duration_days` and omit calendar dates.

Schema reminder:

```json
{
  "format": "pentest-panel-schedule",
  "version": 1,
  "name": "optional label",
  "start_date": "YYYY-MM-DD or omit",
  "end_date": "YYYY-MM-DD or omit",
  "duration_days": 10,
  "tasks": [
    {
      "title": "string, required",
      "description": "string",
      "phase": "string",
      "start_offset": 0,
      "end_offset": 0,
      "duration_days": 1,
      "status": "planned",
      "assignees": ["username"]
    }
  ]
}
```

Now read the source material that follows and produce the JSON.

---

## Document fields

| Field | Type | Required | Meaning |
|---|---|---|---|
| `format` | string | yes | Must be `pentest-panel-schedule`. Unknown values are rejected. |
| `version` | number | no | Currently `1`. Extra future fields are ignored. |
| `name` | string | no | Label only. Does **not** rename the engagement on import. |
| `start_date` | `YYYY-MM-DD` | no | Kickoff. Used as the default anchor when applying offsets. |
| `end_date` | `YYYY-MM-DD` | no | Last in-scope day. |
| `duration_days` | integer ≥ 1 | no | Inclusive length of the test. If `end_date` is omitted, it is computed from kickoff. |
| `tasks` | array | yes | Ordered list. Import order is the chart order within each phase. |

## Task fields

| Field | Type | Required | Meaning |
|---|---|---|---|
| `title` | string | **yes** | Shown on the row. Keep it under ~60 characters. |
| `description` | string | no | Longer notes. |
| `phase` | string | no | Groups rows on the chart. Empty tasks land under “Unphased”. |
| `start_offset` | integer | preferred | Calendar days from kickoff. `0` is kickoff day. May be negative for pre-work. |
| `end_offset` | integer | no | Inclusive end, relative to kickoff. Defaults to `start_offset`. |
| `duration_days` | integer ≥ 1 | no | Alternative to `end_offset`: `end_offset = start_offset + duration_days - 1`. |
| `start_date` / `end_date` | `YYYY-MM-DD` | fallback | Used only when `start_offset` is absent. If the document also has `start_date` and the importer picks a different kickoff, these dates are shifted by the same delta. |
| `status` | string | no | One of `planned`, `in_progress`, `blocked`, `done`, `skipped`. Anything else becomes `planned`. |
| `assignees` | string[] | no | Matched case-insensitively to Team usernames first, then display names. Unknown names are skipped with a warning; they do not fail the import. Matched people are also added to the engagement’s staffing list. |

Offset fields win over absolute dates on the same task.

## How import applies dates

1. Anchor (kickoff) is chosen in this order: the date the operator picks in the UI → `start_date` on the JSON → the engagement’s existing start date.
2. Tasks with `start_offset` are placed on `anchor + offset`. This is why offset templates are reusable: import the same file next month, pick a new kickoff, done.
3. Tasks with only `start_date` stay on that calendar day, unless the JSON also has a document `start_date` that differs from the chosen kickoff — then the whole block slides.
4. A template that uses offsets **must** have an anchor. If the engagement has no start date yet, the importer asks for one.

Replace vs append: the UI offers both. Replace deletes existing tasks on that engagement first. Append keeps them and adds the file’s tasks after.

## What the panel ignores

- `id`, `engagement_id`, `sort_index`, `created_at`, `updated_at` — always assigned on import.
- Nested objects other than `tasks`.
- HTML / Markdown in `description` (stored as plain text).
- More than 500 tasks (the whole file is rejected).

## Example (offset template, reusable)

A ten-calendar-day internal test. Kickoff is whatever date you pick on import.

```json
{
  "format": "pentest-panel-schedule",
  "version": 1,
  "name": "Internal network pentest — 10 day",
  "duration_days": 10,
  "tasks": [
    {
      "title": "Kickoff & rules of engagement",
      "description": "Confirm in-scope ranges, emergency contacts, and testing hours.",
      "phase": "Planning & Scoping",
      "start_offset": 0,
      "duration_days": 1,
      "status": "planned"
    },
    {
      "title": "Internal reconnaissance",
      "description": "DNS, AD enumeration, subnet mapping. No exploitation yet.",
      "phase": "Reconnaissance",
      "start_offset": 0,
      "end_offset": 2,
      "status": "planned"
    },
    {
      "title": "Initial access attempts",
      "phase": "Initial Access",
      "start_offset": 2,
      "end_offset": 4,
      "status": "planned"
    },
    {
      "title": "Lateral movement",
      "phase": "Lateral Movement",
      "start_offset": 4,
      "end_offset": 6,
      "status": "planned"
    },
    {
      "title": "Privilege escalation / DA path",
      "phase": "Privilege Escalation",
      "start_offset": 5,
      "end_offset": 7,
      "status": "planned"
    },
    {
      "title": "Evidence & data handling check",
      "description": "Confirm what can leave the network; stage proof packages.",
      "phase": "Exfiltration",
      "start_offset": 7,
      "duration_days": 1,
      "status": "planned"
    },
    {
      "title": "Draft report & debrief",
      "phase": "Reporting",
      "start_offset": 8,
      "end_offset": 9,
      "status": "planned"
    }
  ]
}
```

Importing this with kickoff `2026-09-21` places kickoff on Monday the 21st and reporting on the 29th–30th.

## Example (absolute dates, one specific week)

Use this shape when the source document already names calendar days and you do not care about reuse.

```json
{
  "format": "pentest-panel-schedule",
  "version": 1,
  "start_date": "2026-09-21",
  "end_date": "2026-10-02",
  "tasks": [
    {
      "title": "Kickoff",
      "phase": "Planning & Scoping",
      "start_date": "2026-09-21",
      "end_date": "2026-09-21",
      "status": "planned",
      "assignees": ["admin"]
    }
  ]
}
```

## API (optional)

Same JSON the file uses:

- `GET /api/engagements/:id/schedule` — download the current schedule as this document (includes both offsets and absolute dates).
- `POST /api/engagements/:id/schedule/import` — body is either the document, or `{ "mode": "replace"|"append", "anchor_date": "YYYY-MM-DD", "schedule": { ...document } }`.
- `GET /api/schedule-spec` — this spec, as Markdown.
