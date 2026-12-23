# MonPol IQ — notes for Claude Code

MonPol IQ scores Fed and ECB communications as hawkish/dovish and aggregates them into a stance
index. Frontend: React + Vite + shadcn (src/). Backend: Supabase edge functions (Deno) in
supabase/functions/. The project was built with Lovable and syncs with GitHub.

## Scoring rules (do not break)

- Communications are scored by a frozen, deterministic scorer:
  supabase/functions/_shared/frozen-scorer.ts + frozen_scorer_bundle.json + frozen_decision_bundle.json.
  **Never edit, reformat or regenerate these files.** Any change alters scores.
  A deliberate model change means a new bundle version and a full history rescore.
  Tried Dec 2026 (owner, after the MPSI paper, SSRN 6859459: keywords 70% + FinBERT 30%, judged by correlation with the
  funds-rate level): the public Fed stance model gtfintechlab/model_federal_reserve_system_stance_label (RoBERTa-large on
  labelled FOMC minutes sentences; CC BY-NC-SA, non-commercial) on the 1,114 Fed communications that count in the index
  (77,841 policy-relevant sentences, the frozen scorer's own split; (hawkish − dovish)/(hawkish + dovish + neutral), mapped
  onto our scale on 2017 only). It agrees with ours (r 0.69; minutes 0.86) but our model got worse: 0.3209 → 0.3263 replacing
  ours, 0.3264 keeping the statements' decision reading, 0.3234 averaged (worse in 2018–22, 0.367 → 0.365 in 2023–26; t +0.4
  to +0.6). Monthly tone (statements, minutes, Chair) against the next 6 months' rate change: ours 0.59, the model 0.47
  (2017–2026); against the rate level both ~0.35 (2020–25). Not adopted. A level correlation rewards lagging the rate (the
  rate 6 months earlier scores 0.88); judge tone on what comes next.
- Rate-decision documents (FOMC statement, ECB "Monetary policy decisions"; see isDecisionDoc() in
  sentiment-analysis/index.ts) are scored as action + words (decision-v1.0): the decision is read from
  the text and sets the base score; the other sentences, normalised on the statement genre, move it.
  All other documents use the general scorer, whose output is unchanged by the decision layer.
- Surveys (bank lending, loan officer, consumer expectations, SAFE, monetary analysts) and the ECB's "New data release" notices
  (wage tracker; Dec 2026) go to the statistical channel on both the Fed and ECB side (shouldReclassifyAsStatistical()), at
  score 0 (they count in neither channel). Rows stored as communications before a rule existed (Dec 2026: the Apr 2026 SAFE
  release at +1.0, three wage-tracker notices) are moved by mode 'fix-misfiled' (admin; dry run unless apply; old score kept
  in policy_dimensions.misfiled), which also deletes BIS speeches by non-voting acting governors (below).
- AI-found member remarks (sources 'GC Member Remark' / 'Fed Official Remark') come from a model that recalls
  them from memory, so they can be invented. They are scored on real text only after verification
  (_shared/remark-sources.ts): a published article that names the speaker, matches the headline and quotes
  them on policy. The scored text is the speaker's attributed sentences, stored in policy_dimensions.source_text,
  with the result in policy_dimensions.source_resolution. Unverified remarks keep the AI summary, get no URL and
  are marked verified:false. Never score a remark from an unverified URL. Admin mode: resolve-remarks.
- Gemini is allowed ONLY for: scraping/discovery (member-remark search,
  cross-language dedup, ECB URL fallback). SEPs are read from the Fed's own table, no AI (Dec 2026, below).
  Never route other communications to scoreWithGemini(). Every Gemini call goes through _shared/ai.ts
  (aiToolCall, or aiChatCompletions for OpenAI-style bodies): Google's Gemini API when GEMINI_API_KEY is set,
  else Lovable's gateway (LOVABLE_API_KEY). Never call the gateway URL directly.
- The Predictions page functions (monetary-intelligence, market-futures) are
  forecasting, not scoring, and call Gemini through _shared/ai.ts: Google's Gemini API when the secret
  GEMINI_API_KEY is set (AI Studio key, free tier; GEMINI_MODEL, default gemini-3-flash-preview), else the
  Lovable gateway (LOVABLE_API_KEY). market-futures takes market-implied probabilities only from published
  pricing found through Google Search grounding (sources in web_sources); without a grounded search they stay
  null, never estimated. Cached 4h in analysis_cache. monetary-intelligence (v8) also gets the published short rates
  against the policy rate (fetchCurve, _shared/market-data.ts) and is told that moves are common (Fed 30 of 80
  meetings, ECB 21 of 79 since 2017): its old prompt leaned on "sound cautious while holding" and called a hold
  before every 2026 hike. Its Fed/ECB next-meeting odds are no longer shown anywhere (Predictions comparison, AI
  outlook, Dashboard AI view and its CIE widget, track record, ois-curve model path): removed Dec 2026 at the owner's
  request because their stored record lost to market pricing. The site shows only its EUR/USD and US 10-year views
  ("AI market view", untested).
- Market rates come from _shared/market-data.ts only: FRED (DFF, DFEDTARU, DTB3, DTB6, DGS1, DGS2; API key, else the
  public fredgraph CSV) and the ECB Data Portal (€STR, DFR, AAA spot curve). ois-curve is built from it with no AI
  (market curve only; the AI model path was removed Dec 2026). Never ask a model for rates or prices.
  market-history returns the curve (~2 years), short6m (6-month since 2016-09: DTB6 and AAA SR_6M, the fitted
  model) and edge.ECB (AAA 3M/1Y/2Y and Euribor 6M/1Y monthly averages, dated at the month end by atMonthEnd(), since
  2016-09: the edge signals' benchmark). Browser fallback (src/lib/market-history-client.ts, loaded through
  src/lib/api/market-history.ts) when the function cannot be reached or lacks a series: US Treasury daily par yield
  curve (6 Mo column), the ECB Data Portal for the ECB series.
- Empirical Policy Corner (src/components/predictions/EmpiricalPolicyPanel.tsx; edge function policy-reaction; logic in
  _shared/reaction-function.ts; no AI; rebuilt Dec 2026 at the owner's request): each bank's inertial reaction function
  (Clarida–Galí–Gertler) re-estimated from published data on every refresh (cached 12h, 'policy_reaction_v18'):
  i(t+1) = c + ρ·i(t) + a·(inflation − 2) + b·slack, monthly since 1999, months at the lower bound left out, inputs as
  published by each month end (Fed: core PCE one month late, CBO natural rate minus unemployment one month late; ECB:
  HICP one month late, spliced from Eurostat after the ECB series ends in 2025; slack = the HLW euro-area output gap,
  one quarter late (_shared/hlw.ts, hlwKnownIn), else euro-area unemployment two months late against its 10-year average,
  and the card's label says which). Slack chosen Dec 2026 by a walk-forward test fixed in advance, judged from 2016 on the
  NY Fed's real-time vintages: the output gap won for the ECB (one-month 0.118 vs 0.126, direction 23 vs 21 of 30;
  short window, slightly worse from 2005 on today's estimates) and lost for the Fed (0.254 vs 0.231, 38 vs 39 of 52;
  neutral rate −2% on the full history), so the Fed keeps the unemployment gap. Shows the rule-implied ("desired") rate i* = (c + a·π + b·slack)/(1 − ρ), the gap to
  the actual rate (90% ranges: Newey–West, delta method; a gap is "clear" only when the actual rate is outside the range),
  next month's rule rate, contributions, long-run responses, and a walk-forward record from 2005 (one
  month against "no change"; six-month direction of the rule's gap against market pricing). Chosen from three versions
  fixed in advance: + financial stress (NFCI/CISS) made it unstable and worse; + market pricing helped one month ahead but
  left no steady state. It is a benchmark, not a forecaster (Fed direction: market 88 vs rule 65 of 103 moves). The Fed's long-run inflation response is
  loosely pinned down (Dec 2026: 1.59 on all months, 90% range 0.2–3.0; 0.21 up to 2008; 0.94 without the 2022–23 hikes): the
  page says so. It replaced fixed coefficients from an external notebook, fixed "regime probabilities" and a US corporate
  yield used as the euro credit spread. Never paste coefficients back in; rates come through _shared/market-data.ts.
- Taylor Rule Corner (src/components/predictions/TaylorRulePanel.tsx; edge function taylor-rule; logic in _shared/taylor-rules.ts;
  no AI; rebuilt Dec 2026 at the owner's request): what the standard published rules prescribe, the same rules for both banks:
  Taylor (1993) r* + π + 0.5(π − 2) + 0.5·gap; balanced approach (Yellen 2012) with 1.0 on the gap; first difference
  (Orphanides 2003) from the rate 3 months before + 0.5(π − 2) + 0.5·(gap − gap a year before); and Taylor with r* fixed at 2%
  to show what r* does. π: Fed core PCE, ECB HICP (euroHicp() in _shared/market-data.ts: ECB series, continued from Eurostat),
  one month late. r* and the output gap: Holston–Laubach–Williams (New York Fed .xlsx, read by _shared/hlw.ts by its headers),
  one quarter late, latest carried forward. Rate: effective fed funds; ECB overnight rate (EONIA, €STR from Oct 2019); monthly
  averages. Record since 2000 off the lower bound (rate < 0.3): distance to the rate set, and 6-month direction against market
  pricing (2-year minus the rate); market pricing called it better than every rule (Fed 117 vs 93 of 147 for Taylor).
  "As published then" (Dec 2026): from 2016 the rules also read with r* and the gap as the NY Fed published them at the time
  (its real-time file, one sheet per vintage from 2015Q4: parseHlwVintages; vintageKnownIn: a vintage is used from two quarters
  after its last data point, never when over a year old, so none from mid-2021 to March 2023 when HLW was suspended), with a
  record comparing hindsight and real time on the same months (Fed Taylor: average distance 1.53 → 1.04pp, direction 42 → 44
  of 58, market 51). Without that file the real-time parts are left out. r* range (Fed): the level rules are also read with
  the other published estimates (rstarSources, rstarKnownIn): Laubach–Williams (NY Fed, US only, parseLw: one-sided columns)
  and the FOMC's SEP median longer-run funds rate (FRED FEDTARMDLR) minus 2; Dec 2026: 1.01–1.54%, Taylor 4.84–5.37%. The
  ECB publishes no regular r*, so the euro area has HLW alone. Cached 12h ('taylor_rules_v4').
  It replaced r* = 2% and fixed natural unemployment rates, unemployment used as the output gap without Okun's factor, a
  "Yellen rule" with 1.0 on inflation, and a static regression that duplicated the Empirical Policy Corner.
  Never fit it to the decisions (that is the Empirical corner) and never paste r* or gaps in: they come from the HLW file.
- Edge over market pricing, 3 and 6 months (Edge Signals panel 1; src/lib/edge-horizon.ts, no AI; asked for by the owner
  Dec 2026): per bank, month by month since 2017, the market benchmark (all we can get, same for both horizons, not
  picked by results: Fed bills 3M/6M + Treasuries 1Y/2Y; ECB AAA 3M–2Y + Euribor 6M/1Y; each minus the policy rate,
  plus the published anchor) against the same plus the
  median tone of the Board (Fed Board / ECB Executive Board only, the same people across the history) × off the lower
  bound (offFloor: at the floor words cannot move rates). Logistic odds of a net hike/hold/cut over the horizon and ridge
  expected bp; walk-forward from 2019 (only months whose outcome was known). Chosen from ~25 candidates (words, data
  momentum, Sahm rule, core momentum, Baa/NFCI/VIX/CISS, equities, oil, EUR/USD, sentiment, curve slope, 2Y momentum).
  Against the full-curve benchmark: Fed 3 months better in both 2019–22 and 2023–26 (calls and bp); Fed 6 months bp
  better in both, calls worse after 2023; ECB better in 2023–26 (at the floor before). Against a single-tenor benchmark
  the Fed 2023–26 calls were mixed: how much it adds moves with the benchmark. Experimental: the panel shows its record;
  never present it as proven. FROZEN as edge-v1 (Dec 2026, EDGE_MODEL; src/test/edge-model-frozen.test.ts pins its output):
  never change how calls are computed under that version; a change is edge-v2. Each month end from Nov 2026 is recorded
  once (monthEndCall: data dated up to that day, fits on months whose outcome was known) by sentiment-analysis mode
  'record-edge-calls' (admin; _shared/edge-calls.ts; analysis_cache 'edge-call', "<version>:<asOf>", write-once, never
  edited or deleted), sent automatically when an admin opens Edge Signals or Predictions, once the governors' (BIS) and
  presidents' (FRASER) history is loaded (votersHistoryMissing) and the rates come from the backend (never from the browser's fallback reads). scoreRecorded() judges them when the horizon passes: that live record is the real test. Recorded
  alongside: market alone, + Board median (the model), + voters' median (every rate-setter; a second try, Dec 2026:
  Fed sized moves slightly better, calls worse, also with the FRASER presidents; ECB worse). Tried and not adopted: Treasuries net of the term premium (NY Fed ACM,
  Kim–Wright on FRED) as the Fed benchmark; the market alone scored worse with them, so the plain curve stays. Also tried
  for an edge-v2 (Dec 2026, rule fixed in advance: beat v1 in both periods on Brier and bp in 3 of 4 bank-horizon pairs,
  worse overall in none; market and economic signals only, owner's preference: no forecasts such as FOMC dots or dealer
  surveys): one horizon-matched spread; level + slope; ordered logit (2 of 4, the nearest miss); Fed+ECB pooled (ECB much
  better, Fed worse); the Empirical corner's rule gap (worse everywhere). None passed that rule.
  edge-v2 (src/lib/edge-v2.ts, Dec 2026, owner: "the best model out of all tests"): per bank, horizon and measure the best
  of all those variants on the 2019–26 walk-forward (V2_SPEC): Fed 3m = v1 unchanged; Fed 6m odds = ordered logit
  (src/lib/ordered-logit.ts, Newton) on the shared tenors pooled with the ECB, size = the 6-month spread + Board tone;
  ECB 3m/6m = ordered logit and ridge on the shared tenors + Board tone, pooled with the Fed (on its own the ECB had never
  seen a hike before Jul 2022). Brier v1 → v2: Fed 6m 0.672 → 0.623 (worse than the market after 2023), ECB 3m 0.334 →
  0.195, ECB 6m 0.628 → 0.352; bp: Fed 6m 75 → 72, ECB 33 → 20 and 61 → 39. Picked from ~16 on the same history, so part
  of it is luck. v2 is the model shown (EdgeHorizonPanel: market vs model; useEdgeHorizon returns { v1, v2 }); v1 stays
  frozen and both are recorded each month end ('edge-v2:<asOf>' holds market + model; monthEndCallV2). FROZEN as edge-v2
  (src/test/edge-v2-frozen.test.ts): a change is edge-v3. mediansAt() is memoised per items list (v1, v2 and recording
  read every month end; ~17ms each). Tried as additions to v2 and not adopted (Dec 2026): inflation expectations (US 5y and
  5y5y breakevens, Michigan 1y, Cleveland Fed 1y; EC consumer price expectations EA21; level and 3-month change): gains at
  best within chance (t −0.3 to −0.8), the curve already prices them; no free euro inflation-swap series. Also tried
  (Dec 2026, rule: better in both periods and Newey–West t < −2): Bauer–Swanson block, Gilchrist–Zakrajšek excess bond
  premium, vacancies/unemployed, trimmed-mean PCE, median CPI, NY Fed GSCPI, policy uncertainty US/Europe: 1 pass in 76
  (EPU Europe, ECB 6m odds; wrong sign, chance-level count): not adopted. Board tone from policy speeches only (macro-
  adjacent out): −3.3% loss, t −1.49, 57 of 92 months better: not significant; the owner adopted it as edge-v3.
  edge-v3 (src/lib/edge-v3.ts, Dec 2026, owner's choice): v2's fits with the Board's tone from policyItems() (macro-adjacent
  communications left out, e.g. Schnabel's "Made in Europe", which the frozen scorer read as dovish). Brier v2 → v3: Fed 3m
  0.343 → 0.334, ECB 3m 0.195 → 0.180, ECB 6m 0.352 → 0.345; bp Fed 3m 32.7 → 31.3, Fed 6m 72 → 71, ECB 6m 39.2 → 38.9.
  v3 is the model shown (useEdgeHorizon returns { v1, v2, v3, board3 }; the panel's Board tone is v3's); v1, v2 and v3 are all
  recorded each month end ('edge-v3:<asOf>', monthEndCallV3). FROZEN (src/test/edge-v3-frozen.test.ts): a change is edge-v4.
  Tried as additions to v3 and not adopted (Dec 2026, same rule): the owner's inflation study's forecasts (bondpredictor,
  real-time median of 16 models, horizon-matched; forecast − latest y/y, forecast − 2): 0 passes in 16, best Fed 3m odds
  0.334 → 0.312, t −1.63, 2023–26 only. Live use would also need that study's monthly forecasts as a feed.
  swingVoterMap finds each communication's speaker once and the roster's word patterns are compiled once (identical results;
  the edge history went from ~4.5s to ~0.8s per version in the browser). Shown on
  Edge Signals and on Predictions ("where we claim an edge"): at the next meeting the market is the better guide.
- Tone shifts (Communications page; src/components/analytics/SpeechShifts.tsx, logic in src/lib/speech-shifts.ts; no AI;
  Dec 2026 at the owner's request): replaced the Gemini "contradiction detector" (function deleted), which set a structural
  speech against a monetary-policy one and wrote its own explanation. Computed from the frozen scores: monetary-policy speeches
  only (not macro-adjacent/operational, and at least 25% of the scorer's sentences on policy stance or inflation: its audit's
  dimension_n / n_sentences), each given to its member by the roster. Flags: a speech vs the member's previous one, or vs
  colleagues' median in the 60 days before, beyond 3× the member's usual amount (median over their history; the bank's when
  they have fewer than 5) and at least 0.25. Shows both documents, scores and the scorer's own top sentences.
- Edge Signals page (src/pages/EdgeSignals.tsx, logic in src/lib/edge-signals.ts): swing-voter map, last word before
  the blackout, marginal statement tone and FOMC dissents, press-conference prepared vs Q&A (with minutes/accounts vs
  presser), reaction elasticity and data change since the previous release, all computed from frozen scores, the roster
  and the calendar. Document signals come from sentiment-analysis mode 'text-signals' (admin; _shared/text-signals.ts),
  stored in analysis_cache 'text-signals'/'latest'; it still computes Beige Book districts, which the page no longer
  shows. Removed Nov 2026 at the owner's request: who moves first (tone vs 2-year yield), Fed→ECB lead-lag, Beige Book
  by district.
- Speaker calibration uses baselines of UNCALIBRATED scores (rawScoreOf: raw_score when calibrated). The stored
  history is brought in line by sentiment-analysis mode 'recalibrate-history' (admin; dry run unless apply; paged), which
  also clears calibration fields left on operational rows. Speakers are keyed by surname (speakerKey(title, source)):
  "Name: Title", the Fed Board's "Surname, Title" (source 'Fed Speech'), "… by Chair/Governor Name …" titles and the
  Bundesbank feed (its President). Applying recalibration re-reads the shrinking change list from the top each call
  (pageStart/nextOffsetAfter); skipping ahead by offset would jump over rows.
- ECB history before the live feeds (2017 on) comes from sentiment-analysis mode 'backfill-ecb-history' (admin; dry run
  unless apply; paged per year; _shared/ecb-history.ts): the ECB's yearly index pages (Executive Board speeches and
  interviews, which end mid-2024; decisions, press conferences, accounts) and the ECB's all-speeches CSV for every year:
  speeches the index does not list (same title within 3 days), English only (isEnglishText; text, no page URL:
  policy_dimensions.text_source). Only Executive Board members on the date (ECB_EXECUTIVE_BOARD, kept equal to the
  roster's ecb-board entries by a test); frozen scorer only; rows tagged backfill:ecb-history. The blog is left out.
  Before spring 2017 the documents have no "ecb." prefix (is170119.en.html): ECB_KINDS ids accept both since Dec 2026 (the
  Jan and Mar 2017 press conferences and three 2017 accounts had been missed), and the Jan and Mar 2017 decisions, absent
  from the decisions page, are ECB_UNLISTED_DECISIONS (pr170119/pr170309). Re-run 2017 and 2022 (9 Jun 2022 decision and
  press conference were missed by the first run; the pages are listed and load).
  Extracted text has control characters removed (stripControlChars, _shared/text-clean.ts; in extractPdfText and
  fetchPageText): PDFs with two-byte fonts (ECB slide decks) read as "\u0000T\u0000h…", Postgres refuses \u0000, and rows
  are written in batches, so one such document failed its whole batch silently (Dec 2026: Lane's 25 May 2022 slides, 763
  NULs, kept four other ECB 2022 documents out until they were stored one by one; tests/text_clean_test.ts).
- Fed history (2017 on) comes from mode 'backfill-fed-history' (same routine, backfillHistory(); _shared/fed-history.ts):
  Board speeches from /newsevents/<year>-speeches.htm (live "Surname, Title" form) and, per FOMC meeting
  (fomchistorical<year> / fomccalendars), the statement, minutes and press-conference transcript at the live URLs.
  A "monetary…a" page counts as an FOMC statement only if it records the vote (isFomcStatementText), else a facility
  or strategy release would be read as a hold. It also reads Board members' testimony to Congress (/newsevents/<year>-
  testimony.htm, parseFedTestimonyPage; this year from the testimony feed, kept only when the page's speaker links a Board
  biography: staff are left out), as "Name: Title", source 'Fed Testimony'. SEPs (Dec 2026): _shared/sep-tables.ts reads any SEP table 2017–2026 from the Fed's page, no AI (the same layout every
  year, the previous SEP's medians on the same page; the 16 Mar 2022 table is at fomcprojtable…, sepTableUrls tries both;
  tests/sep_tables_test.ts). The scrape stores a new SEP at 0 and runSepScoring scores every stored SEP from its table before
  the FED index is stored (the table kept in policy_dimensions.sep_table; a new SEP_SCORE_VERSION re-scores them all); the
  Gemini read of the table was removed. History: mode 'backfill-sep-history' (admin; dry run unless apply; from_year/to_year,
  default 2017 to this year; rows tagged backfill:sep-history; Admin "SEP history"): only Mar 2025 on was stored. Weights
  (owner, Dec 2026, "moderate"): the dots count twice and the dot for the year after next is added (SEP_SCORE_OPTIONS), and an
  SEP counts as two statements (SEP_WEIGHT, documentWeight() in BOTH scoring-weights files). Weight test before (all 38 SEPs
  then found 2017–2026, our model walk-forward): today's 0.3226; dots ×2 + year after at 2× a statement 0.3232 (t 1.19); the
  dots alone at 3× 0.3244 (t 2.17, worse): every heavier option slightly worse, within noise for the moderate one. Regional
  presidents come from BIS (New York) and FRASER (below). Rows tagged backfill:fed-history. Former Board members are in
  the roster with since/until (since = joined the committee). Dec 2026: the 3 Mar 2020 (unscheduled) statement is not stored
  though the page is listed and passes isFomcStatementText: re-run 2020.
  Each scrape re-reads and re-scores binding documents stuck at 0 (rescoreZeroPolicyDocs, POLICY_TITLE_FOR_REPAIR: decisions,
  statements and, since Dec 2026, press-conference transcripts, minutes and accounts; the 29 Oct 2025 FOMC press conference).
- The other rate-setters' history (2017 on) comes from mode 'backfill-bis-history' (bank, year; same routine,
  backfillHistory(..., 'bis'); _shared/bis-history.ts): the BIS central bankers' speeches archive, one zip per year with
  the texts, read as a stream (bisArchiveEntries: inflated on the fly, CsvStream jumps with native string search, only our
  rate-setters' rows kept). Never read a year whole in the edge function: the old whole read (~670MB, >1s CPU for the
  20MB CSV) exceeded its memory/CPU allowance and failed as "non-2xx". The Admin page shows the function's own error and
  HTTP status (functionError(), src/lib/api/backend-modes.ts). Taken by the speaker's own role (rolePhrase: not "former", not "at time of speaking Deputy"), as in the live
  BIS path: euro-area governors once their country is in the euro area (EURO_AREA_ENTRY), Reserve Bank presidents in
  voting years, which in that archive means the New York Fed president (Dudley, Williams); other regional presidents
  have no archive we can read. Source 'Member Speech (BIS)', rows tagged backfill:bis-history; Bundesbank speeches with an
  English Bundesbank copy stay with the Bundesbank feed. Former governors are in the roster with since/until; a member who
  changed role (Lane, Vujčić, Williams) has one entry per role, the earlier listed first.
- The other Reserve Bank presidents (2017 on) come from mode 'backfill-fraser-history' (year; same routine, 'fraser';
  _shared/fraser-history.ts): FRASER's "Statements and Speeches of <president>" collections, read from the plain-text copy
  (else the PDF). Only voters: in office (FRASER_COLLECTIONS since/until) and in a year their bank votes (countsOn); New
  York is left to BIS; non-voting presidents stay out (owner, Dec 2026). FRASER lists items only through page scripts and
  per-item metadata (~1,000 requests), so the kept items are indexed offline: scripts/build-fraser-index.ts writes
  _shared/fraser_index.json (284 speeches, Dec 2026; rerun it to pick up FRASER's later additions, which lag by months).
  Documents only (itemFromMetadata): three 2017 Kaplan items are videos (.mp4 of 60–160MB in the PDF field, no text);
  reading one ran the edge function out of memory (HTTP 546). fetchPageText never loads video/audio/image or a body over
  MAX_PAGE_BYTES (25MB, readCapped).
  Not found without FRASER's API key: Bullard, Kashkari, Schmid. Source 'Member Speech (FRASER)', rows tagged
  backfill:fraser-history. src/test/fraser-roster.test.ts checks the roster gives every indexed speech to its president, as a
  voter on the day. After all backfills the Fed has ~110–180 communications a year against ~230–430 for the ECB: the FOMC
  has 12 voters, the Governing Council 26.
- dissent_history (FED) is rebuilt from the FOMC statements by sentiment-analysis mode 'rebuild-dissents' (admin; dry run
  unless apply; fomcDissents() in _shared/text-signals.ts). Do not enter dissents by hand.
- Prediction track record (src/lib/track-record.ts): stored AI predictions scored against recorded decisions (no longer
  shown since the AI odds were removed; the panel shows the fitted models).
  Fitted models (src/lib/empirical-model.ts, no AI), owner's choice Nov 2026 ("option 1"), shown side by side on
  Predictions and the Dashboard: OUR MODEL = the published index (headline: words and data; rate actions left it Dec 2026)
  + direction of the last move + the realized-action anchor as an input of its own (MeetingInputs.anchor, owner Dec 2026); MARKET-IMPLIED = the 6-month rate minus the policy rate (Fed range midpoint, ECB deposit rate; null when the
  rates cannot be loaded), labelled as the market's view, not our forecast. Both logistic P(hike)/P(cut), pooled over both
  banks, fitted on every decision since 2017 (POLICY_CALENDAR) with what was known the day before; judged walk-forward from
  2018 (each meeting from earlier meetings only; never leave-one-out, which leaks the future); exact Newton fit. Where
  the two disagree is flagged, with the record of who was right (disagreements()). Tested Nov 2026: our model 0.35 Brier,
  market-implied 0.28, no change 0.67; words add nothing to the market; the words index's own settings and inflation
  breakevens (5y/10y/5y5y, Cleveland Fed) add no predictive power; for the ECB our model is about as good as the market
  measure. Tested Dec 2026 (rule: better in 2018–22 and 2023–26, t < −2): the index without macro-adjacent speeches,
  our model 0.345 → 0.334, t −1.99, better in both periods and for both banks (80 of 143 meetings), index today Fed
  0.285 → 0.323, ECB 0.213 → 0.227: applied Dec 2026 at the owner's request (countsInIndex, below). The owner's inflation study
  (bondpredictor, real-time median of 16 models, 3 months ahead): forecast change (forecast − latest y/y) and forecast − 2
  add nothing to our model; the change added to the market measure gave 0.278 → 0.238, t −2.08, but all of it in 2023
  (0.76 → 0.42; 2018–22 0.175 → 0.174) with the wrong sign (forecast falling inflation → hike: the banks kept hiking
  past the peak), and a plain AR forecast does as well: not adopted. Our model needs the data part's history (backfill-fred, backfill-eurostat below). The AI pivot-probability and
  multi-horizon panels (and their functions) were removed Dec 2026 at the owner's request because their stored record lost
  to market pricing (Mar–Nov 2026: next-meeting Brier Fed 0.38 vs 0.33, ECB 0.61 vs 0.50; 1–3 month direction right 12
  and 6 of 31 against the market's 31 and 28; pivot Brier Fed 0.28 vs 0.14, ECB 0.40 vs 0.21).
- Data-release history (admin; dry run unless apply; from/to): 'backfill-fred' = ALFRED first releases with their real
  publication dates (FRED_API_KEY), Admin runs 2017–2024; 'backfill-eurostat' = euro area 2017–2025 from Eurostat's
  database (_shared/eurostat-history.ts: the live feed's series and metric names, scored with the live EU thresholds;
  revised figures, approximate release dates, both noted in reasons). Live feeds cover from 2025 (US) / 2026 (euro area).
  Eurostat's releases differ only in ?code=… (ec.europa.eu/eurostat/product?code=2-07122026-ap): canonicalUrl
  (_shared/canonical-url.ts, shared by every duplicate check) keeps that code. Until Dec 2026 it dropped the query, so the
  releases of one day in one scrape read as one document and only the first was kept: no euro-area GDP stored after
  5 Jun 2026 (it shares its day with other releases). The feed lists ~20 releases, so the next scrape brings back the latest;
  'backfill-eurostat' takes metrics (series) and gaps_only (leave out a release when that series has a stored print within
  45 days): Admin "Euro-area GDP: fill 2026 gaps", run after a scrape.
- FOMC minutes are dated when released (about three weeks after the meeting), the title keeps the meeting date:
  minutesReleaseDates() reads the date the Fed's calendar pages state, else minutesReleaseFallback() (+21 days).
  The live scraper takes its meetings from MEETINGS_2026. Stored rows from before are moved by mode 'redate-fomc-minutes'
  (admin; dry run unless apply); a meeting-day row whose release-day copy is stored already is deleted instead (copies).
  Dec 2026: 71 of 87 stored minutes (2017–2025) were still on the meeting day: run it once with apply. Pair minutes with their meeting by minutesMeetingDate() (URL/title), never by item_date.
- Meeting pages (src/lib/meeting-links.ts): a meeting links the run-up (after the previous meeting, before the decision
  day) and the decision day's own releases, never what came after it; minutes/accounts belong to the next cycle.
- Committee members (Committee/Speakers pages, speaker analytics) come from src/data/committee-roster.ts
  (verified roster with dates). Update it when a member changes; departed members keep an `until` date.
- Data channel of the index (statsAggregate in BOTH scoring-weights files; decided Nov 2026): economic releases only
  (MARKET_SERIES, the FRED breakeven and 10Y-2Y spread, are left out), each series once at its latest print in the
  60-day window (latestDataPrints, dataSeriesKey), weighted by stat_weight, with no recency decay inside the window.
  Each release is scored by its LEVEL (sv thresholds / ss()). ScoreAttribution and the Statistical Data card use it.
- Data change (_shared/consensus-surprise.ts, surpriseOf/applyTrendSurprise; "surprise" in the code is a misnomer):
  each print vs the previous print of its own series, scaled by that series' recent release-to-release changes; no
  forecasts or consensus, no AI. Call it a change in anything users read, never a surprise. Recorded in
  policy_dimensions.surprise and shown on Edge Signals "Data change since the previous release" (src/lib/data-change.ts);
  it does NOT change net_score or stat_weight. Older rows stored with the 0.35·level + 0.65·surprise blend are put back to their level
  by sentiment-analysis mode 'restore-stat-levels' (admin; dry run unless apply).
- Items Layer 1 marks 'operational' (policy_dimensions.relevance) are never scored: they stay at 0, are
  skipped by the frozen backfill, are not speaker-calibrated and do not count in speaker baselines.
  Rows stored before Layer 1 existed (Dec 2026: 335 scored, newest Aug 2026) get their tag from mode 'retag-relevance'
  (admin; bank; dry run unless apply; paged, 8 per call (texts are fetched one by one); retagVerdict in _shared/relevance-filter.ts: from the title when
  the title decides, else the page text read again from the URL, the same verdict import gives). Operational ones go to 0
  with the old score in policy_dimensions.retag.previous. Dec 2026 preview: 75 scored rows leave the index (48 ECB, 27 FED),
  260 stay policy; our model's record 0.346 → 0.347 (no gain: a consistency fix).
  Title test (Dec 2026, fixed in advance; rule: better in 2018–22 and 2023–26, t < −2): a policy-tagged communication whose
  title names a macro-adjacent subject and no policy subject becomes macro-adjacent, whatever the body says (Cook's 11 Dec 2026
  "Continuous Improvement in Financial Stability Analysis" counted at −0.29). T1, Layer 1's whole MACRO_ADJACENT list on the
  title (166 scored rows): 0.3221 → 0.3204, t −1.63; T2, its first pattern only (financial stability, credit, bank lending,
  housing, fiscal, debt, tariffs, trade, energy prices; 119 rows): 0.3209, t −2.06, both periods: passes narrowly, two variants
  tried. T2 applied Dec 2026 at the owner's request: titleNamesMacroSubject() in _shared/relevance-filter.ts, used by
  countsInIndex() in BOTH scoring-weights files (the browser file carries a copy of the patterns, kept equal by
  src/test/index-relevance.test.ts). The stored tag is not changed, so the frozen edge models (policyItems reads the tag)
  and the tone shifts read what they did. With the moderate SEP weights (Dec 15 data, 144 meetings): our model 0.3221 →
  0.3211 with the SEPs as stored (t −1.86), 0.3223 with the SEP history added (old code on that history 0.3226, t −0.41);
  index today Fed 0.272 → 0.301, ECB 0.351 → 0.363.
- Do not change weights, tiers, decay (communications), the 10% speaker cap or the policy anchor
  (supabase/functions/_shared/scoring-weights.ts, src/lib/scoring-weights.ts). Exception decided by the owner, Nov 2026:
  the anchor half-life is 60 days (was 120) in BOTH files, the value that predicted decisions best walk-forward.
  Exception decided by the owner, Dec 2026: the realized-action anchor (35% of the headline) is NOT in the published index:
  headline = α·comms + (1−α)·stats in BOTH files (BlendResult has no anchor/omega; the Dashboard card, Score Attribution,
  the methodology card and the monetary-intelligence prompt no longer show it). The index history and every past index
  value are recomputed from the stored rows, so the history has no anchor either. policyActionAnchor/ANCHOR_PARAMS stay in src/lib/scoring-weights.ts as a model input: our model (above) and the frozen edge models (edge-v1/v2/v3: market curve + recent rate actions;
  changing that is edge-v4); the backend copy was removed. Effect on Dec 2026 data: index today Fed 0.313 → 0.389, ECB
  0.235 → 0.275; our model 0.347 → 0.383 Brier, right 112 → 98 of 143 (t 2.93, worse): the rate moves carried the
  information. The anchor as its own input of our model (index without it): 0.323, 117 of 143, better in both periods
  (t −1.79 vs the old index): adopted by the owner, Dec 2026 (ourRow = [lastMove, headline, anchor]; empirical-model.ts).
  Exception decided by the owner, Dec 2026: communications Layer 1 tagged macro-adjacent (structural, financial-stability,
  research) are left out of the index: countsInIndex() in BOTH files, applied in commsWindow, weightedAggregate and
  blendedAggregate; it reads policy_dimensions.relevance or a `relevance` column, so backend reads of the index
  (sentiment-analysis loadAllItemsForAggregation, check-alerts, monetary-intelligence) select
  relevance:policy_dimensions->>relevance (src/test/index-relevance.test.ts). Also left out (owner, Dec 2026): sources that are
  not rate-setters, NOT_RATE_SETTERS = ['ECB Blog'] (mostly staff economists; the ECB history backfill never stored the blog,
  so the live index and its history now match; ECB index 0.249 → 0.255 that day, 9 posts in the window). Also left out
  (owner, Dec 2026): title rule T2 (above). Exception decided by the owner, Dec 2026: an SEP weighs twice a statement
  (SEP_WEIGHT = 2, documentWeight(); above).
- After every Fed/ECB decision, record its bps in src/data/meeting-schedule.ts AND POLICY_ACTIONS in
  _shared/scoring-weights.ts (data, not weights): they feed the rate facts in the predictions prompt (currentPolicyRate()),
  the fitted model's last move and rate-action input, and the edge models' rate-action input (no longer the published
  index, Dec 2026). Predictions, alerts and the Dashboard all read publishedIndex().
  The scrape stores the same numbers in sentiment_scores (storeIndex in sentiment-analysis: score_1 = communications
  only, score_2 = the headline; read by the counterfactual and policy-copilot prompts) from the index window only
  (loadIndexItems: 120 days, newest first, paged). The old read took 1000 rows in no order, so with the backfilled
  history (FED ~5,000 rows) the stored score was off (Dec 2026: FED 0.272 vs 0.313, ECB 0.178 vs 0.249).
  Decisions from 2017 to Jan 2025 are in DECISION_HISTORY (meeting-schedule.ts, checked against the stored
  statements); POLICY_CALENDAR = history + calendar feeds the browser anchor at past dates and the fitted model, and
  policyRateOn() must add up to the backend's currentPolicyRate() (test). Pages that list meetings keep CENTRAL_BANK_MEETINGS.
- SCORER_MODE secret: shadow | frozen | frozen-only | ai. MEMBER_SOURCE: bis (default) | both | ai | off.
  Member communications come from BIS speeches (real URL, full text) and, for the FED, presidents' speeches
  on the regional banks' own sites (_shared/fed-speeches.ts), kept only if by the bank's current president
  (configured by name per bank; New York/Dallas/SF lists only reach the president's speeches). Fed-site import:
  a few pages per bank per scrape, rejections remembered in analysis_cache 'fed-speech-skip', admin preview
  fed-speeches-report, runs only when the secret FED_SITE_SPEECHES=on. When a president changes, update
  FED_SPEECH_SOURCES and delete that bank's 'fed-speech-skip' rows.
- Bundesbank feed ('Bundesbank Speech', _shared/bundesbank.ts): kept only if English and by the Bundesbank
  President (BUNDESBANK_PRESIDENT; update when it changes). His items come from this feed; the BIS path adds
  his speeches only when the Bundesbank has no English copy (German-only there, English on BIS; sameTitle()).
  German-only items without an English version stay out: the frozen scorer is English-only. Admin check for
  stored rows: bundesbank-check.
- Speech twins (_shared/speech-twins.ts, Dec 2026): one speech stored twice is one speech. Same bank, speaker (surname
  from "Name: Title" or "Surname, Title") and title (case, punctuation ignored), and the same date (a Reserve Bank's site
  and BIS; a Board speech also published as testimony) or at most 3 days apart with lengths within 10% (the same text
  delivered again). pruneDuplicateComms drops them over the whole history on each scrape (its URL pass never grouped
  them: the index counted Williams's "The Economic Mixdown" twice), and every feed checks isStored (title|date or twinKey)
  before importing. Same title with a clearly different length stays two speeches (Lane 23 and 24 Sept 2026). Kept: a
  scored copy; on the same date the more binding document, then the longer text (the bank's own copy); else the first
  delivery. Dec 2026: 8 of 4,303 rows (Williams from BIS twice, Bowman 2024, Brainard 2017, Evans 2019, ...). A title
  without a speaker equal to a speaker's title the same day is a copy (ECB listed Lane's 25 Mar 2026 speech with and
  without his name; bodyKey at import). urlCopies: one URL stored on two dates is one document; minutes keep the release
  date, anything else the first date (Dec 2026: 8 FOMC minutes stored on the meeting day and again on release, counted
  twice). A scan of all 4,303 rows by URL, title words, scorer counts and same speaker/day found nothing else.
- Only rate-setters count. ECB: Governing Council (Executive Board + euro-area NCB governors). FED: Board +
  regional presidents in a year their bank votes (fomcVoterBanks(): New York always, others by the fixed
  rotation, judged by the speech date; applies to BIS and Fed-site speeches). Acting governors count when they hold the
  governor's powers (Sharon Donnery, Central Bank of Ireland, Jun–Aug 2019: in the roster), not when they have no vote at the
  ECB (Margarita Delgado, Banco de España, 11 Jun–6 Sep 2024: NON_VOTING_ACTING in _shared/member-sources.ts, skipped by both
  BIS paths).
- The AI remark search (MEMBER_SOURCE 'ai'/'both') recalls from memory and returned 2024 news with 2026
  dates; keep it off unless verified sources are required.
  ADMIN_EMAILS: comma-separated emails allowed to run maintenance modes.
- sentiment-analysis has verify_jwt = false: any mode that writes data must check isAdminRequest(). Every mode but the
  read-only 'text-signals-access' is in the admin list (tests/modes_test.ts checks it); 'repair-transcripts', which rescores
  stored documents, ran before the check until Dec 2026. isAdminRequest also accepts the header x-admin-key equal to the
  function secret ADMIN_API_KEY (_shared/admin-key.ts, Dec 2026, owner: maintenance from a Claude Code session; at least 32
  characters, constant-time compare, never logged; tests/admin_key_test.ts). In a Claude Code cloud session the key is a
  network secret for xkmthvuvfscqqkiqkayy.supabase.co (header x-admin-key), added by the proxy: send a dummy value. Dry runs
  are free to run; ask the owner before any apply.
- The scrape runs daily at 21:41 UTC from .github/workflows/daily-scrape.yml (Dec 2026): one call per bank (FED, then ECB;
  {bank, days: 365}), as the Communications page's refresh button sends them, with the public address and key from .env; no
  deploy needed, and workflow_dispatch starts it by hand. Before it, the scrape ran only when someone pressed refresh
  (Communications or Statistical Data), so nothing was stored from 18 to 23 Dec 2026. Check its runs with
  gh api repos/alperdroid/monpoliq/actions/runs; GitHub pauses scheduled workflows after 60 days without repository activity.
- Deploys: the backend is Lovable Cloud (project xkmthvuvfscqqkiqkayy), owned by Lovable: no Supabase dashboard, no
  access token, no API. Edge functions are deployed only by the owner asking Lovable in the project chat ("Deploy all edge
  functions"); Lovable does not deploy them when commits sync from GitHub. A Claude Code session cannot deploy. After a
  merge that changes supabase/functions, tell the owner it needs that deploy, then check the live function before running
  anything against it: 'text-signals-access' (read-only) returns `modes` and `can_recompute` (true = the admin key is
  accepted). .github/workflows/deploy-functions.yml is off (manual only; it needs SUPABASE_ACCESS_TOKEN, which a Lovable
  Cloud project cannot have); kept for a move to the owner's own Supabase project, which the owner declined in Dec 2026
  (a manual migration: database export with users, secrets, sign-in settings; one-way).
- sentiment-analysis refuses modes it does not know (_shared/modes.ts KNOWN_MODES, unknownModeError); only a request
  without a mode (or 'scrape') runs the scrape. Add every new mode to KNOWN_MODES (tests/modes_test.ts checks it).
  Before this guard an Admin button for a not-yet-deployed mode ran the old scrape instead. 'text-signals-access'
  (read-only) also returns `modes`; the Admin page checks it (src/lib/api/backend-modes.ts) before sending a new mode.

## Checks before any commit

npx tsc -p tsconfig.app.json --noEmit && npm run build && npx vitest run
deno check supabase/functions/sentiment-analysis/index.ts   (no errors)
deno run --allow-read supabase/functions/_shared/tests/member_sources_test.ts   (14/14)
deno run --allow-read supabase/functions/_shared/tests/decision_test.ts         (62/62, hold, general unchanged)
deno run --allow-read supabase/functions/_shared/tests/remark_sources_test.ts   (20/20)
deno run --allow-read supabase/functions/_shared/tests/source_probe_test.ts     (9/9)
deno run --allow-read supabase/functions/_shared/tests/fed_speeches_test.ts     (32/32)
deno run --allow-read supabase/functions/_shared/tests/bundesbank_test.ts       (14/14)
deno run --allow-read supabase/functions/_shared/tests/market_data_test.ts      (14/14)
deno run --allow-read supabase/functions/_shared/tests/text_signals_test.ts     (16/16)
deno run --allow-env supabase/functions/_shared/tests/ai_test.ts               (10/10)
deno run --allow-read supabase/functions/_shared/tests/trend_surprise_test.ts   (8/8)
deno run --allow-read supabase/functions/_shared/tests/speaker_calibration_test.ts (18/18)
deno run --allow-read supabase/functions/_shared/tests/ecb_history_test.ts        (25/25)
deno run --allow-read supabase/functions/_shared/tests/fed_history_test.ts        (20/20)
deno run --allow-read supabase/functions/_shared/tests/eurostat_history_test.ts   (7/7)
deno run --allow-read supabase/functions/_shared/tests/modes_test.ts              (8/8)
deno run --allow-read supabase/functions/_shared/tests/bis_history_test.ts        (15/15)
deno run --allow-read supabase/functions/_shared/tests/fraser_history_test.ts     (11/11)
deno run --allow-read supabase/functions/_shared/tests/reaction_function_test.ts  (13/13)
deno run --allow-read supabase/functions/_shared/tests/taylor_rules_test.ts       (23/23)
deno run --allow-read supabase/functions/_shared/tests/speech_twins_test.ts       (24/24)
deno run --allow-read supabase/functions/_shared/tests/retag_test.ts              (13/13)
deno run --allow-read supabase/functions/_shared/tests/canonical_url_test.ts       (7/7)
deno run --allow-read supabase/functions/_shared/tests/misfiled_test.ts           (9/9)
deno run --allow-read supabase/functions/_shared/tests/sep_tables_test.ts         (14/14)
deno run --allow-read supabase/functions/_shared/tests/admin_key_test.ts          (10/10)
deno run --allow-read supabase/functions/_shared/tests/text_clean_test.ts         (6/6)
