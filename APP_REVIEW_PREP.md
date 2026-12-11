# Daily Diet — WhatsApp Publishing / App Review Preparation

Prepared: 2026-12-11. **Preparation only — nothing submitted, nothing published.**
Meta app: **Daily Diet**, App ID `1088826400595356`, currently **In development / Unpublished**.
Business portfolio ID `1603143384930589`. WhatsApp test number +1 (555) 646-7309,
Phone Number ID `1558660047323292`, Messaging account ID `1689304076108307`.
GAS backend: webhook verified and working (test webhook received); real WhatsApp
inbound is blocked only because the app is unpublished.
Messenger is separately restricted until 2027-01-07 — out of scope for this task.

## The key distinction (read this first)

Meta has **two different gates**, and only one of them blocks Winnie today:

1. **Publishing the app (Development → Live mode).** This is what unblocks
   real WhatsApp inbound: while unpublished, Meta delivers only dashboard test
   webhooks, never production messages. Going Live requires the app's basic
   settings to be complete (privacy policy URL, app icon, category, contact
   email) and a **real registered phone number** (the test number only works
   for pre-added recipients). Business verification is *not* required for
   Standard Access / own-use, but Meta's dashboard may still ask for it in
   the WhatsApp flow — **this must be confirmed in the dashboard check below**.
2. **App Review / Advanced Access** for `whatsapp_business_messaging` and
   `whatsapp_business_management`. Meta grants **Standard Access automatically**
   to Business apps, and states: *"if you are using the API for yourself as a
   Direct Developer, you do not need Advanced access or app review."*
   Advanced Access is only needed when **other businesses** use the app (e.g.
   via Embedded Signup / Tech Provider). Daily Diet is Winnie's own bot for
   her own WhatsApp Business account, so App Review is very likely **not
   required** — but the dashboard check must confirm the app's current access
   level before deciding. Do **not** request permissions Winnie doesn't need:
   Meta lists requesting unnecessary permissions as a common rejection reason.

## ✅ Already done

- [x] GAS webhook verified and saved (Messenger + WhatsApp); test webhook
      received by GAS (2026-12-11 08:47, doPost completed).
- [x] Permanent WhatsApp token created (System User DailyDietBot, never
      expires) and stored as `WHATSAPP_TOKEN` in GAS Script Properties,
      verified by read-back; token carries `whatsapp_business_management` +
      `whatsapp_business_messaging` scopes (debug_token verified).
- [x] `messages` webhook subscription enabled (v27.0) plus 9 other fields.
- [x] Privacy policy exists and is **live** at
      https://winnie-lin.space/daily-diet/privacy.html
      (verified loading 2026-12-11; covers Web App + LINE, bilingual ZH/EN,
      last revised 2026-10-11).
- [x] At least one successful API call made with each WhatsApp permission
      (prerequisite for any App Review submission; token scopes verified).
- [x] Bot behaviour is complete and testable: `說明` (list menu),
      `今日` (summary), meal photo/text/voice logging, `喝水` / `體重`
      commands — all WhatsApp-only wording.
- [x] Facebook Page "Daily Diet" exists (ID 820888771608933); app icon/cover
      already use the panda branding.

## 📝 Prepared in this task (drafts, not submitted)

- [x] **Privacy addendum draft** — `PRIVACY_POLICY.md` in this repo.
      Adds a WhatsApp/Messenger section (ZH + EN) to the live policy, grounded
      in the actual code (phone number as `WA:<phone>` ID, profile-name
      storage, Gemini photo analysis, per-user Gist storage, log masking).
      Includes a merge checklist. **Not merged into `public/privacy.html`
      and not pushed** (see "Needs Winnie" below).
- [x] **App Review written descriptions (drafts)** — use only if Advanced
      Access is pursued:
  - `whatsapp_business_messaging`: "Daily Diet is a personal diet-tracking
    assistant. Users message the business on WhatsApp first (e.g. send a food
    photo or text '今日' for today's summary); the app replies with meal
    analysis, calorie/protein estimates, daily summaries, and hydration/weight
    logging confirmations. Messages are sent only in reply to user messages
    within the 24-hour customer-service window. The app does not send
    marketing or unsolicited messages."
  - `whatsapp_business_management`: "The app uses this permission to manage
    its own WhatsApp Business account assets only: the registered phone
    number, webhook subscription, and message templates. It is used solely
    for Daily Diet's own business account, not for any other business."
- [x] **Screencast scripts (drafts)** — only needed if App Review is pursued:
  1. Messaging: screen-record the app sending a message to a WhatsApp number
     and the message arriving in the WhatsApp client (Meta also accepts a
     recording of the API Setup cURL request sending a message). No audio;
     1080p or better; English UI if possible; captions explaining each step.
  2. Management: screen-record creating a message template in WhatsApp
     Manager (or the app using the Management API). One recording per
     permission — never a single video for several permissions, never
     screenshots.
- [x] **Submission notes (from Meta's guide):** submission order is select
      permissions → business verification (if prompted) → data handling →
      app settings (icon must not include Meta trademarks; privacy policy URL;
      category; contact email) → app verification (describe how reviewers can
      test the app — give them the WhatsApp test number + "send 說明";
      never include personal Meta account credentials) → submit. Draft
      submissions are not reviewed. Do not change app settings after
      submitting (may require re-review). Average turnaround for WhatsApp
      review is ~24 hours per Meta; general guide says within a week.

## ❓ Still needs a browser check (NOT done — subagent has no live browser)

The parent agent must run a signed-in browser task on Meta for Developers /
Business Settings to confirm:

1. **App Dashboard → Settings → Basic:** what is missing? (Privacy Policy
   URL set? Terms of Service URL? App icon? Category? Contact email?
   Data-deletion instructions/callback URL?)
2. **App mode / publishing:** does the dashboard offer the Live-mode toggle,
   and what does it block on? (Business verification? Real phone number?
   Payment method?)
3. **Business verification status:** Business Settings → Business Info /
   Security Center — is portfolio `1603143384930589` verified, not started,
   or pending? What exactly does it ask for?
4. **WhatsApp → API Setup / Configuration:** current access level of each
   permission (Standard vs Advanced), test-number limits, and whether
   "Register your WhatsApp phone number" (production) is outstanding.
5. **WhatsApp Manager → Phone numbers:** display-name approval status, and
   whether a payment method is on file for conversation charges.

## 🙋 Needs Winnie (decisions / items only she can provide)

1. **Strategy decision — Live-only, or Live + App Review?**
   Recommendation from the research: try **Live mode for own-use first**
   (Standard Access). Pursue App Review / Advanced Access only if the
   dashboard says it is required, or if she later wants other businesses to
   use the bot. Winnie's call.
2. **Business verification — does she have a registered business?**
   Meta business verification requires a **registered business**; a personal
   ID alone cannot pass it (individual verification was discontinued).
   Accepted documents: business registration / license, certificate of
   incorporation, government-issued business tax document, business bank
   statement, utility bill in the business name. In Taiwan the equivalent is
   a sole-proprietorship registration （商業登記） or company registration.
   If Winnie has no registered business for Daily Diet, options are:
   (a) register a sole proprietorship, (b) stay on Standard Access / own-use
   only (no business verification), or (c) accept the 250-unique-users-per-
   24h messaging limit for unverified businesses. **This is the biggest
   open question — please ask her.**
3. **Real production phone number.** The test number (+1 555) only works for
   pre-added recipients. Going live for real users needs a number not
   currently registered on WhatsApp consumer/Business app, plus display-name
   approval, plus a payment method for Meta's per-conversation charges.
   Winnie earlier decided to test only and defer a formal WhatsApp number —
   confirm whether she now wants a real number, and which one.
4. **Privacy policy merge + deploy.** Approve merging `PRIVACY_POLICY.md`
   into `public/privacy.html` and pushing (repo AGENTS.md says auto
   build/push after changes, but this task's instruction was "do not publish
   anything yet", so nothing was pushed — the files are local only).
   After merge: rebuild, verify the live URL, then set it as the app's
   Privacy Policy URL in App Dashboard → Settings → Basic.
5. **Screencasts (only if App Review is pursued).** Winnie (or Muse with
   her phone) must record the two videos above; reviewers need a test
   WhatsApp number and the instruction "send 說明".
6. **Business info consistency.** If business verification is pursued, the
   portfolio's legal name, address, phone, and website must match the
   submitted documents **character for character** — Winnie must supply the
   exact registered details.

## Suggested order of operations

1. Browser dashboard check (parent agent) → confirms what actually blocks Live.
2. Winnie decides: Live-only vs Live + App Review; business-verification path.
3. Merge privacy addendum → rebuild/push → verify live policy URL → set it
   in App Dashboard.
4. Register real phone number + payment method (if going live for real users).
5. Switch app to Live → re-test real WhatsApp inbound (`說明` from a real
   phone, not the dashboard test webhook).
6. Only if required: record screencasts → submit App Review → wait for decision.

## Sources

- Meta docs as summarised by Z-API Omni Academy, "Pass Meta App Review for
  whatsapp_business_messaging" (accessed 2026-11-04 in that article):
  https://omni.z-api.io/academy/articles/meta-app-review-whatsapp-business-messaging-permission/
- Meta business verification for individuals: https://www.tryadeli.com/blog/meta-business-verification-individual-developer
- WhatsApp setup guides: https://www.alintro.com/docs/whatsapp-meta-setup/,
  https://toolsanatomy.com/docs/channels/whatsapp,
  https://wapimanager.com/docs/whatsapp-setup
- Repo: `docs/MESSENGER_WHATSAPP_SETUP.md`, `public/privacy.html`,
  `gas/09_PlatformMessaging.js` (WhatsApp data handling), `README.md`
  (live site https://winnie-lin.space/daily-diet/).
