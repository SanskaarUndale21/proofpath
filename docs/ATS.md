# ATS interop: webhooks and CSV export

ProofPath screens and ranks applicants by proof. Many employers still keep their system of record in an ATS
(Greenhouse, Lever, Zoho Recruit and others). Two ways to connect:

1. **Outbound webhooks**: signed JSON for every new application, stage change and offer.
2. **CSV export** of a job's pipeline, shaped for each ATS's bulk import.

Both follow blind review: a candidate is the org's code name (for example `K-7QD2M`) until someone in the org reveals
the name (a logged action, usually at shortlist). Before that, no name, email, phone, college or link that identifies
the person ever leaves ProofPath.

Settings: recruiter app, **Account > Integrations** (`/r/settings/integrations`). Only org admins can change them.

## Webhooks

### Setup

| Field | Notes |
| --- | --- |
| URL | `https://` only (`http://localhost` allowed for local testing, or set `WEBHOOKS_ALLOW_HTTP=1`). |
| Events | any of `application.created`, `application.stage_changed`, `offer.created`. |
| Secret | `whsec_...`, shown once when the webhook is created or rotated. Keep it on your server. |

API (recruiter token):

```
GET  /api/hire/integrations/webhook                      config (secret masked) + last 50 deliveries
PUT  /api/hire/integrations/webhook                      {url, events, active}  (admin)
POST /api/hire/integrations/webhook/rotate               new secret, shown once (admin)
POST /api/hire/integrations/webhook/test                 sends a "ping" event now (admin)
POST /api/hire/integrations/webhook/deliveries/{id}/retry
GET  /api/hire/integrations/webhook/deliveries/{id}      full payload and response of one delivery
```

### Request

`POST <your url>` with `Content-Type: application/json` and these headers:

| Header | Example |
| --- | --- |
| `X-ProofPath-Event` | `application.stage_changed` |
| `X-ProofPath-Delivery` | `418` (delivery id, the same on every retry) |
| `X-ProofPath-Signature` | `t=1766217600,v1=5f2b...` |
| `User-Agent` | `ProofPath-Webhooks/1` |

Body:

```json
{
  "id": "evt_8c1f0a6b2d9e4f11",
  "type": "application.stage_changed",
  "api_version": "2026-12-01",
  "created_at": "2026-12-20T10:15:02.120Z",
  "org": { "id": "org_rao", "name": "Example Employer Pvt Ltd" },
  "data": {
    "application": {
      "id": "app_3f9a1c2b7d",
      "stage": "shortlisted",
      "stage_label": "Shortlisted",
      "previous_stage": "review",
      "reason_code": null,
      "cycle": 1,
      "source": "feed",
      "applied_at": "2026-12-02T08:00:00.000Z",
      "url": "https://<your ProofPath host>/r/applicant?id=app_3f9a1c2b7d"
    },
    "job": { "id": "job_91b2", "title": "Junior software developer", "location": "Mysuru" },
    "candidate": { "ref": "K-7QD2M", "revealed": false, "name": null },
    "scores": { "proof": 74, "trust_band": "high", "keyword": 41 }
  }
}
```

* `application.created`: same shape, `previous_stage` is null and `stage` is `applied`.
* `offer.created`: adds `data.offer = { "id", "pay", "start_date", "reply_by" }`. An `application.stage_changed` to
  `offer` is sent as well.
* `ping`: `data = { "message": "Test delivery from ProofPath" }`.
* `candidate.name` is filled only when `candidate.revealed` is true. Use `candidate.ref` as the external id: it is
  stable per org and never changes after a reveal.

Stages: `applied`, `review`, `interview` (AI interview), `shortlisted`, `panel`, `offer`, `hired`, `not_now`
(rejected, with feedback to the candidate), `withdrawn`. Reason codes on `not_now`: `skill_level`, `must_have`,
`stronger`, `knockout`, `role_closed`, `integrity`, `withdrew`, `offer_declined`, `other`.

### Verify the signature

`v1` is `hex(HMAC_SHA256(secret, "<t>.<raw body bytes>"))`. Reject the call if it does not match or if `t` is more
than 5 minutes old. Compare in constant time, on the raw body (before any JSON parsing).

```python
import hashlib, hmac, time

def verify(secret: str, body: bytes, header: str, tolerance=300) -> bool:
    parts = dict(p.split("=", 1) for p in header.split(",") if "=" in p)
    t = int(parts.get("t", "0"))
    if abs(time.time() - t) > tolerance:
        return False
    want = hmac.new(secret.encode(), f"{t}.".encode() + body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(want, parts.get("v1", ""))
```

```js
import crypto from 'node:crypto'
export function verify(secret, rawBody, header, tolerance = 300) {
  const p = Object.fromEntries(header.split(',').map(x => x.split('=')))
  if (Math.abs(Date.now() / 1000 - Number(p.t)) > tolerance) return false
  const want = crypto.createHmac('sha256', secret).update(`${p.t}.`).update(rawBody).digest('hex')
  return p.v1?.length === want.length && crypto.timingSafeEqual(Buffer.from(want), Buffer.from(p.v1))
}
```

### Delivery and retries

* Any 2xx response is success. Anything else, a timeout (10 s) or a connection error is a failure.
* Retries after 1 min, 5 min, 30 min, 2 h and 12 h (6 attempts in all), then the delivery is marked `failed`.
  A failed delivery can be retried by hand from the settings page.
* Deliveries can arrive more than once and out of order: use `id` (event id) to drop duplicates and
  `created_at` to order stage changes.
* Retries run from `POST /api/legal/cron` (header `Authorization: Bearer $CRON_SECRET`). Run it every few minutes.
* The delivery log (status, attempts, HTTP code, first 300 characters of the response) is kept 90 days.

## CSV export

```
GET /api/hire/jobs/{job_id}/export.ats.csv?ats=generic|greenhouse|lever|zoho
GET /api/hire/jobs/{job_id}/export.csv          ProofPath's own detailed sheet (proof, trust, interview, projects)
```

Every export is written to the audit log with the number of revealed rows. Blind rows carry the code name in place of
the name and `(blind)` as the last name, so an import never creates a person record with a real name before reveal.

| ats | Columns |
| --- | --- |
| generic | Candidate reference, Name, Revealed, Job ID, Job title, Stage, Stage code, Applied on, Source, Proof score, Trust band, Recommendation, Profile URL |
| greenhouse | First Name, Last Name, Job ID, Job Name, Stage, Source, Application Date, Notes, Candidate ID |
| lever | Name, Posting ID, Posting, Stage, Origin, Created At, Tags, Notes, External ID |
| zoho | First Name, Last Name, Job Opening ID, Posting Title, Candidate Status, Source, Created Time, Skill Set, Candidate ID |

## Mapping notes

### Stage mapping

| ProofPath | Greenhouse | Lever | Zoho Recruit |
| --- | --- | --- | --- |
| applied | Application Review | New applicant | New |
| review | Application Review | Reached out | In Review |
| interview (AI) | Preliminary Screen | Phone screen | Interview-to-be-Scheduled |
| shortlisted | Phone Interview | Phone screen | Qualified |
| panel | Face to Face | On-site interview | Interview-Scheduled |
| offer | Offer | Offer | Offer-Made |
| hired | Hired | Hired | Hired |
| not_now | Rejected | Archived (rejected) | Rejected |
| withdrawn | Withdrawn | Archived (withdrew) | Withdrawn |

Stage names in your ATS are configurable, so treat this table as a starting point and adjust it in your import step.

### Greenhouse

* Use the Harvest API from a small receiver: `application.created` -> `POST /v1/candidates` with the code name as
  `first_name`, `(blind)` as `last_name`, and `candidate.ref` stored in a custom field or as an external id tag.
* `application.stage_changed` -> `POST /v1/applications/{id}/move` with the mapped stage id. `not_now` ->
  `POST /v1/applications/{id}/reject` with a rejection reason mapped from `reason_code`.
* After reveal (`candidate.revealed: true`), `PATCH /v1/candidates/{id}` with the real name.
* CSV: Greenhouse bulk import takes First Name, Last Name, Job, Source. The other columns go in Notes.

### Lever

* `application.created` -> `POST /v1/opportunities` with `name` set to the code name, `origin: "sourced"`,
  `tags: ["proofpath"]` and `postings: [<posting id>]`. Keep `candidate.ref` in the opportunity's `sources` or a tag.
* `application.stage_changed` -> `PUT /v1/opportunities/{id}/stage` with the mapped stage id; `not_now` ->
  `PUT /v1/opportunities/{id}/archived` with an archive reason.
* Lever's CSV import matches Name and Posting; the External ID column holds `candidate.ref`.

### Zoho Recruit

* `application.created` -> Recruit API `POST /recruit/v2/Candidates` (First_Name = code name, Last_Name = `(blind)`,
  Source = ProofPath), then associate with the Job Opening.
* `application.stage_changed` -> change `Candidate_Status` on the association with the mapped value.
* Zoho's import wizard maps by column header; the sheet above uses Zoho's default field labels.

## Security notes

* The secret is stored server side to sign requests and is never returned after the first display. Rotate it from
  settings if it leaks; old signatures stop matching at once.
* Payloads contain no email, phone, college, marks, face data or interview words.
* Only org admins can change the URL, rotate the secret, send tests or retry deliveries.
