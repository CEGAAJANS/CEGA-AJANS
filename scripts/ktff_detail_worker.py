#!/usr/bin/env python3
"""
KTFF Continuous 10-Second Live Match & Detail Worker (GitHub Actions)
--------------------------------------------------------------------
1) --check-only mode (fast ~2s, zero installs):
   Checks https://ktff.org/canli-maclar + ktff-sync?mode=pending-details.
   Exits cleanly if there are no live matches, no matches starting within 25m,
   and no pending detail enrichments.
2) Live / Detail mode:
   - Opens ONE headless Chrome UC session (Xvfb), clears Cloudflare once, and
     reuses the session for parallel in-browser fetches (supports 10+ simultaneous
     live matches in ~1-2 seconds!).
   - Enriches any recent backlog matches missing goals/lineups/referees.
   - If ANY match is live OR kicking off within 25 minutes, stays alive in a
     continuous 10-second loop until EVERY live match is 100% confirmed finished
     (including 110'-140'+ extra time & penalty shootouts) plus post-match
     final verification passes!
   - The instant a score changes on /canli-maclar, immediately fetches
     ?tab=events via the warm Chrome session, ingests the goal scorer into
     Supabase (mode=ingest-detail), and triggers ktff-sync?mode=live so Web Push
     notifications carry the scorer name immediately with 0 external solver credits.
"""

from __future__ import annotations

import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from typing import Any


DEFAULT_SUPABASE_URL = "https://vgnwzczkskytuozuducz.supabase.co"
KTFF_BASE = "https://ktff.org"
USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)


def get_config() -> tuple[str, str]:
    supabase_url = (os.environ.get("SUPABASE_URL") or DEFAULT_SUPABASE_URL).strip().rstrip("/")
    service_key = (
        os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
        or os.environ.get("KTFF_WORKER_SECRET")
        or ""
    ).strip()
    if not service_key:
        raise RuntimeError(
            "SUPABASE_SERVICE_ROLE_KEY (or KTFF_WORKER_SECRET) environment variable is required."
        )
    return supabase_url, service_key


def call_ktff_sync(
    supabase_url: str,
    service_key: str,
    payload: dict[str, Any],
    timeout: int = 35,
    query: str = "",
) -> dict[str, Any]:
    endpoint = f"{supabase_url}/functions/v1/ktff-sync{query}"
    body = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        endpoint,
        data=body,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {service_key}",
            "apikey": service_key,
            "x-worker-secret": service_key,
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as err:
        err_body = err.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"ktff-sync HTTP {err.status}: {err_body[:300]}") from err


def fetch_direct_html(url: str, timeout: int = 12) -> str:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7",
            "Cache-Control": "no-cache",
            "Referer": f"{KTFF_BASE}/",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.read().decode("utf-8", errors="replace")
    except Exception as exc:
        print(f"[worker] Direct fetch error for {url}: {exc}")
        return ""


def strip_tags(raw: str) -> str:
    cleaned = re.sub(r"<[^>]+>", " ", raw)
    return re.sub(r"\s+", " ", cleaned).strip()


def strip_url_hash(url: str) -> str:
    return url.split("#", 1)[0].strip()


def normalize_ktff_url(href: str) -> str:
    h = strip_url_hash(href)
    if not h:
        return ""
    if h.startswith("http://") or h.startswith("https://"):
        return h
    if h.startswith("/"):
        return f"{KTFF_BASE}{h}"
    return f"{KTFF_BASE}/{h}"


def parse_live_matches_page(html: str) -> dict[str, dict[str, Any]]:
    """Parse https://ktff.org/canli-maclar (no Cloudflare challenge) into live match snapshots."""
    results: dict[str, dict[str, Any]] = {}
    if not html:
        return results

    main_m = re.search(r"<main[\s\S]*?</main>", html, re.IGNORECASE)
    scope = main_m.group(0) if main_m else html
    scope = re.sub(r"<style[\s\S]*?</style>", "", scope, flags=re.IGNORECASE)
    scope = re.sub(r"<script[\s\S]*?</script>", "", scope, flags=re.IGNORECASE)

    card_pattern = re.compile(
        r"<a([^>]*class=[\"'][^\"']*live-match-card[^\"']*[\"'][^>]*)>([\s\S]*?)</a>",
        re.IGNORECASE,
    )
    link_pattern = re.compile(
        r"href=[\"']((?:https?://(?:www\.)?ktff\.org)?/maclar/(?:[^\"'/?#]+/)?(\d+)(?:[?#][^\"']*)?)[\"']",
        re.IGNORECASE,
    )

    for card_m in card_pattern.finditer(scope):
        attrs, body = card_m.group(1) or "", card_m.group(2) or ""
        lm = link_pattern.search(attrs) or link_pattern.search(body)
        if not lm:
            continue
        raw_href, match_id = lm.group(1), lm.group(2)
        status_m = re.search(
            r"<span[^>]*class=[\"'][^\"']*live-match-card__status[^\"']*[\"'][^>]*>([\s\S]*?)</span>",
            body,
            re.IGNORECASE,
        )
        score_m = re.search(
            r"<strong[^>]*class=[\"'][^\"']*live-match-card__score[^\"']*[\"'][^>]*>([\s\S]*?)</strong>",
            body,
            re.IGNORECASE,
        )
        minute_text = strip_tags(status_m.group(1)) if status_m else ""
        score_pair = (
            re.search(r"(\d{1,2})\s*[-–:]\s*(\d{1,2})", strip_tags(score_m.group(1)))
            if score_m
            else None
        )
        results[match_id] = {
            "id": match_id,
            "match_url": normalize_ktff_url(raw_href.split("?", 1)[0]),
            "minute": minute_text,
            "home_score": int(score_pair.group(1)) if score_pair else None,
            "away_score": int(score_pair.group(2)) if score_pair else None,
        }

    if not results:
        for lm in link_pattern.finditer(scope):
            raw_href, match_id = lm.group(1), lm.group(2)
            if match_id not in results:
                results[match_id] = {
                    "id": match_id,
                    "match_url": normalize_ktff_url(raw_href.split("?", 1)[0]),
                    "minute": "",
                    "home_score": None,
                    "away_score": None,
                }

    return results


def write_github_output(key: str, value: str) -> None:
    gh_out = os.environ.get("GITHUB_OUTPUT")
    if gh_out:
        with open(gh_out, "a", encoding="utf-8") as f:
            f.write(f"{key}={value}\n")


def is_cloudflare_blocked(html: str) -> bool:
    if not html or len(html) < 500:
        return True
    return bool(
        re.search(
            r"cf-browser-verification|Just a moment\.\.\.|Attention Required! \| Cloudflare|challenges\.cloudflare\.com",
            html,
            re.IGNORECASE,
        )
    )


def run_browser_worker(
    initial_pending_res: dict[str, Any],
    initial_live_cards: dict[str, dict[str, Any]],
    supabase_url: str,
    service_key: str,
) -> None:
    from seleniumbase import SB  # type: ignore

    poll_interval = max(8, int(os.environ.get("POLL_INTERVAL_SECONDS") or "10"))
    # Up to 195 minutes (~3h15m) per shift — easily covers full 90'+HT+ET+Penalties!
    max_runtime = max(300, int(os.environ.get("MAX_RUNTIME_SECONDS") or "11700"))
    started_at = time.monotonic()

    cf_ready = False

    def wait_for_match_page(sb: Any) -> str:
        for attempt in range(6):
            html = sb.get_page_source()
            if not is_cloudflare_blocked(html):
                return html
            if attempt in (1, 3, 5):
                try:
                    sb.uc_gui_click_captcha()
                except Exception:
                    pass
            time.sleep(3)
        return sb.get_page_source()

    def ensure_cf_session(sb: Any, seed_url: str) -> str:
        nonlocal cf_ready
        if not seed_url:
            return ""
        try:
            sb.uc_open_with_reconnect(seed_url, 4)
            html = wait_for_match_page(sb)
            if not is_cloudflare_blocked(html):
                cf_ready = True
                return html
        except Exception as exc:
            print(f"[worker] Cloudflare warm-up failed for {seed_url}: {exc}")
        cf_ready = False
        return ""

    def fetch_urls_parallel(sb: Any, urls: list[str]) -> dict[str, str]:
        """Fetch up to 6 URLs in parallel inside Chrome reusing cf_clearance cookie (~1-2s total)."""
        nonlocal cf_ready
        unique_urls = [u for u in dict.fromkeys(urls) if u]
        if not unique_urls:
            return {}

        out: dict[str, str] = {}
        if not cf_ready:
            first_html = ensure_cf_session(sb, unique_urls[0])
            if first_html:
                out[unique_urls[0]] = first_html

        remaining = [u for u in unique_urls if u not in out]
        if not remaining:
            return out

        # Run in parallel batches of 6 inside the open browser session
        batch_size = 6
        for i in range(0, len(remaining), batch_size):
            batch = remaining[i : i + batch_size]
            if cf_ready:
                try:
                    sb.set_script_timeout(25)
                    fetched = sb.execute_async_script(
                        """
                        const targets = arguments[0];
                        const done = arguments[arguments.length - 1];
                        Promise.all(targets.map(async (u) => {
                          try {
                            const r = await fetch(u, { credentials: 'include', cache: 'no-store' });
                            if (!r.ok) return [u, ''];
                            const t = await r.text();
                            return [u, t || ''];
                          } catch (e) {
                            return [u, ''];
                          }
                        })).then(entries => done(Object.fromEntries(entries)))
                           .catch(() => done({}));
                        """,
                        batch,
                    )
                    if isinstance(fetched, dict):
                        blocked_any = False
                        for u in batch:
                            html = fetched.get(u) if isinstance(fetched.get(u), str) else ""
                            if html and not is_cloudflare_blocked(html):
                                out[u] = html
                            else:
                                blocked_any = True
                        if not blocked_any:
                            continue
                        # Cookie expired mid-match — re-solve Cloudflare once and retry missing URLs
                        print("[worker] Cloudflare challenge re-triggered; refreshing session...")
                        cf_ready = False
                except Exception as exc:
                    print(f"[worker] Parallel browser fetch error: {exc}")
                    cf_ready = False

            # Sequential recovery for any URL not yet retrieved
            for u in batch:
                if u in out:
                    continue
                html = ensure_cf_session(sb, u)
                if html:
                    out[u] = html
                    # Once recovered, finish remaining items in this batch via fast fetch
                    rest_in_batch = [r for r in batch if r not in out]
                    if rest_in_batch and cf_ready:
                        try:
                            fetched2 = sb.execute_async_script(
                                """
                                const targets = arguments[0];
                                const done = arguments[arguments.length - 1];
                                Promise.all(targets.map(async (u) => {
                                  try {
                                    const r = await fetch(u, { credentials: 'include', cache: 'no-store' });
                                    if (!r.ok) return [u, ''];
                                    return [u, await r.text()];
                                  } catch (e) {
                                    return [u, ''];
                                  }
                                })).then(entries => done(Object.fromEntries(entries)))
                                   .catch(() => done({}));
                                """,
                                rest_in_batch,
                            )
                            if isinstance(fetched2, dict):
                                for ru, rhtml in fetched2.items():
                                    if isinstance(rhtml, str) and not is_cloudflare_blocked(rhtml):
                                        out[ru] = rhtml
                        except Exception:
                            pass
                        break

        return out

    def ingest_match_tabs(
        match_id: str,
        summary_html: str = "",
        events_html: str = "",
        info_html: str = "",
        lineups_html: str = "",
    ) -> dict[str, Any]:
        if not any([summary_html, events_html, info_html, lineups_html]):
            return {"ok": False, "empty": True}
        try:
            return call_ktff_sync(
                supabase_url,
                service_key,
                {
                    "mode": "ingest-detail",
                    "matchId": match_id,
                    "summaryHtml": summary_html,
                    "eventsHtml": events_html,
                    "infoHtml": info_html,
                    "lineupsHtml": lineups_html,
                },
                timeout=30,
            )
        except Exception as exc:
            print(f"[worker] ingest-detail error for {match_id}: {exc}")
            return {"ok": False, "error": str(exc)}

    def trigger_live_push_sync() -> None:
        try:
            res = call_ktff_sync(
                supabase_url,
                service_key,
                {"mode": "live"},
                timeout=30,
                query="?mode=live",
            )
            sent = res.get("notificationsSent") if isinstance(res, dict) else []
            print(
                f"[worker] Triggered ktff-sync?mode=live -> liveNow={res.get('liveNowCount')} "
                f"notificationsSent={sent}"
            )
        except Exception as exc:
            print(f"[worker] Trigger ktff-sync?mode=live warning: {exc}")

    # Track per-match live state across the continuous loop
    match_state: dict[str, dict[str, Any]] = {}
    seen_live_urls: dict[str, str] = {}
    # Post-match confirmation schedule: match_id -> {url, pass1_at, pass2_at, pass1_done, pass2_done}
    finalize_queue: dict[str, dict[str, Any]] = {}

    pending_res = initial_pending_res
    last_pending_poll_at = time.monotonic()
    backlog_swept = False
    consecutive_idle_checks = 0
    loop_count = 0

    with SB(uc=True, xvfb=True, headless=False) as sb:
        while True:
            loop_count += 1
            now = time.monotonic()
            elapsed = now - started_at

            # 1) Fetch /canli-maclar directly (fast ~200ms, never Cloudflare-blocked)
            if loop_count == 1 and initial_live_cards is not None:
                live_cards = initial_live_cards
            else:
                live_html = fetch_direct_html(f"{KTFF_BASE}/canli-maclar", timeout=10)
                live_cards = parse_live_matches_page(live_html)

            # 2) Refresh pending-details from Supabase every 30s (or when live count changes)
            if loop_count > 1 and (now - last_pending_poll_at >= 30):
                try:
                    pending_res = call_ktff_sync(
                        supabase_url, service_key, {"mode": "pending-details"}, timeout=25
                    )
                    last_pending_poll_at = now
                except Exception as exc:
                    print(f"[worker] pending-details poll warning: {exc}")

            pending_list = pending_res.get("pending") if isinstance(pending_res, dict) else []
            if not isinstance(pending_list, list):
                pending_list = []
            pending_by_id = {str(p.get("id")): p for p in pending_list if p.get("id")}
            db_has_live = bool(pending_res.get("hasLiveMatches"))
            db_has_starting_soon = bool(pending_res.get("hasStartingSoon"))

            # 3) Detect newly finished matches (were live on /canli-maclar, now disappeared)
            for prev_id, prev_url in list(seen_live_urls.items()):
                if prev_id not in live_cards and prev_id not in finalize_queue:
                    print(
                        f"[worker] Match {prev_id} left /canli-maclar -> scheduling post-match verification passes!"
                    )
                    finalize_queue[prev_id] = {
                        "url": prev_url,
                        "pass1_at": now + 10,
                        "pass2_at": now + 55,
                        "pass1_done": False,
                        "pass2_done": False,
                    }

            # Register all currently live matches
            for mid, card in live_cards.items():
                if card.get("match_url"):
                    seen_live_urls[mid] = card["match_url"]
                # If a match reappeared (e.g. entered Extra Time / Penalties!), cancel finalize
                if mid in finalize_queue:
                    del finalize_queue[mid]

            # 4) Decide which URLs need fetching on THIS 10-second tick
            fetch_plan: dict[str, dict[str, Any]] = {}  # match_id -> {base_url, tabs: set[str], urgent: bool}
            urgent_score_changed = False

            # 4a) Live matches from /canli-maclar (and DB live matches)
            active_live_ids = set(live_cards.keys()) | {
                mid for mid, item in pending_by_id.items() if item.get("isLive")
            }

            for mid in active_live_ids:
                card = live_cards.get(mid)
                pitem = pending_by_id.get(mid)
                base_url = strip_url_hash(
                    (card.get("match_url") if card else "")
                    or (pitem.get("match_url") if pitem else "")
                    or seen_live_urls.get(mid, "")
                )
                if not base_url:
                    continue

                st = match_state.setdefault(
                    mid,
                    {
                        "last_score": None,
                        "last_events_at": 0.0,
                        "last_lineups_at": 0.0,
                        "last_info_at": 0.0,
                        "lineups_complete": False,
                        "info_complete": False,
                    },
                )

                cur_score = (
                    (card.get("home_score"), card.get("away_score"))
                    if card and card.get("home_score") is not None and card.get("away_score") is not None
                    else (
                        (pitem.get("homeScore"), pitem.get("awayScore"))
                        if pitem
                        else None
                    )
                )
                prev_score = st["last_score"]
                score_changed = (
                    cur_score is not None
                    and prev_score is not None
                    and cur_score != prev_score
                )
                if cur_score is not None:
                    st["last_score"] = cur_score

                total_goals = (
                    (cur_score[0] + cur_score[1])
                    if cur_score is not None and cur_score[0] is not None and cur_score[1] is not None
                    else 0
                )
                db_goal_events = int(pitem.get("goalEventsCount", 0)) if pitem else 0
                missing_goals = total_goals > 0 and db_goal_events < total_goals

                tabs: set[str] = set()
                if score_changed:
                    print(
                        f"[worker] GOAL / SCORE CHANGE on match {mid}: {prev_score} -> {cur_score}! Fetching events immediately."
                    )
                    tabs.add("events")
                    urgent_score_changed = True
                elif missing_goals and (now - st["last_events_at"] >= 15):
                    tabs.add("events")
                elif now - st["last_events_at"] >= 35:
                    # Periodic live refresh for cards, substitutions, extra-time & penalties
                    tabs.add("events")

                need_lineups = (not st["lineups_complete"]) and (
                    (pitem is None or pitem.get("needLineups", True))
                    and (now - st["last_lineups_at"] >= 90)
                )
                if need_lineups:
                    tabs.add("lineups")

                need_info = (not st["info_complete"]) and (
                    (pitem is None or pitem.get("needInfo", True))
                    and (now - st["last_info_at"] >= 180)
                )
                if need_info:
                    tabs.add("info")

                if tabs:
                    fetch_plan[mid] = {
                        "base_url": base_url,
                        "tabs": tabs,
                        "urgent": score_changed,
                    }

            # 4b) Starting-soon matches (pre-match lineups & referees!)
            for mid, pitem in pending_by_id.items():
                if mid in fetch_plan or not pitem.get("isStartingSoon"):
                    continue
                base_url = strip_url_hash(str(pitem.get("match_url") or ""))
                if not base_url:
                    continue
                st = match_state.setdefault(
                    mid,
                    {
                        "last_score": None,
                        "last_events_at": 0.0,
                        "last_lineups_at": 0.0,
                        "last_info_at": 0.0,
                        "lineups_complete": False,
                        "info_complete": False,
                    },
                )
                tabs = set()
                if pitem.get("needLineups") and now - st["last_lineups_at"] >= 120:
                    tabs.add("lineups")
                if pitem.get("needInfo") and now - st["last_info_at"] >= 240:
                    tabs.add("info")
                if tabs:
                    fetch_plan[mid] = {"base_url": base_url, "tabs": tabs, "urgent": False}

            # 4c) Post-match finalization passes (guarantees stoppage goals, FT & penalty shootout!)
            finalized_this_tick: list[str] = []
            for mid, fjob in list(finalize_queue.items()):
                if not fjob["pass1_done"] and now >= fjob["pass1_at"]:
                    fetch_plan[mid] = {
                        "base_url": fjob["url"],
                        "tabs": {"summary", "events", "info", "lineups"},
                        "urgent": True,
                    }
                    fjob["pass1_done"] = True
                    finalized_this_tick.append(mid)
                elif fjob["pass1_done"] and not fjob["pass2_done"] and now >= fjob["pass2_at"]:
                    fetch_plan[mid] = {
                        "base_url": fjob["url"],
                        "tabs": {"summary", "events"},
                        "urgent": True,
                    }
                    fjob["pass2_done"] = True
                    finalized_this_tick.append(mid)

            # 4d) One-time backlog enrichment pass for recently played matches missing details
            if not backlog_swept:
                backlog_swept = True
                backlog_count = 0
                for pitem in pending_list:
                    mid = str(pitem.get("id") or "")
                    if not mid or mid in fetch_plan or pitem.get("isLive") or pitem.get("isStartingSoon"):
                        continue
                    base_url = strip_url_hash(str(pitem.get("match_url") or ""))
                    if not base_url:
                        continue
                    tabs = set()
                    if pitem.get("needSummary"):
                        tabs.add("summary")
                    if pitem.get("needEvents"):
                        tabs.add("events")
                    if pitem.get("needInfo"):
                        tabs.add("info")
                    if pitem.get("needLineups"):
                        tabs.add("lineups")
                    if tabs:
                        fetch_plan[mid] = {"base_url": base_url, "tabs": tabs, "urgent": False}
                        backlog_count += 1
                    if backlog_count >= 12:
                        break

            # 5) Execute all planned URL fetches in parallel inside the single Chrome session!
            if fetch_plan:
                url_to_job: list[tuple[str, str, str]] = []  # (url, match_id, tab)
                for mid, plan in fetch_plan.items():
                    base_url = plan["base_url"]
                    for tab in sorted(plan["tabs"]):
                        if tab == "summary":
                            u = base_url
                        elif tab == "events":
                            u = f"{base_url}?tab=events"
                        elif tab == "info":
                            u = f"{base_url}?tab=information"
                        elif tab == "lineups":
                            u = f"{base_url}?tab=lineups"
                        else:
                            continue
                        url_to_job.append((u, mid, tab))

                fetched_map = fetch_urls_parallel(sb, [u for u, _, _ in url_to_job])

                per_match_html: dict[str, dict[str, str]] = {}
                for u, mid, tab in url_to_job:
                    html = fetched_map.get(u, "")
                    if html:
                        per_match_html.setdefault(mid, {})[tab] = html

                ingested_any_urgent = False
                for mid, tabs_html in per_match_html.items():
                    res = ingest_match_tabs(
                        mid,
                        summary_html=tabs_html.get("summary", ""),
                        events_html=tabs_html.get("events", ""),
                        info_html=tabs_html.get("info", ""),
                        lineups_html=tabs_html.get("lineups", ""),
                    )
                    st = match_state.setdefault(
                        mid,
                        {
                            "last_score": None,
                            "last_events_at": 0.0,
                            "last_lineups_at": 0.0,
                            "last_info_at": 0.0,
                            "lineups_complete": False,
                            "info_complete": False,
                        },
                    )
                    if "events" in tabs_html or "summary" in tabs_html:
                        st["last_events_at"] = time.monotonic()
                    if "lineups" in tabs_html:
                        st["last_lineups_at"] = time.monotonic()
                        if res.get("hasLineups"):
                            st["lineups_complete"] = True
                    if "info" in tabs_html:
                        st["last_info_at"] = time.monotonic()
                        if int(res.get("refereesCount") or 0) > 0:
                            st["info_complete"] = True
                    if fetch_plan.get(mid, {}).get("urgent") and res.get("ok"):
                        ingested_any_urgent = True
                    print(
                        f"[worker] Match {mid} updated ({','.join(sorted(tabs_html.keys()))}): "
                        f"ev={res.get('eventsCount')} lu={res.get('hasLineups')} ref={res.get('refereesCount')}"
                    )

                # Immediately notify ktff-sync?mode=live on score changes or final whistle
                # so Web Push fires right away with the scorer name & 0 external credits!
                if urgent_score_changed or ingested_any_urgent or finalized_this_tick:
                    trigger_live_push_sync()

            # Clean up completed post-match jobs
            for mid in list(finalize_queue.keys()):
                if finalize_queue[mid]["pass1_done"] and finalize_queue[mid]["pass2_done"]:
                    del finalize_queue[mid]

            # 6) Decide whether to KEEP RUNNING or cleanly exit
            has_unverified_finishes = len(finalize_queue) > 0
            still_active = (
                len(live_cards) > 0
                or db_has_live
                or db_has_starting_soon
                or has_unverified_finishes
            )

            if still_active:
                consecutive_idle_checks = 0
                if elapsed >= max_runtime:
                    print(
                        f"[worker] Reached shift handoff limit ({int(elapsed)}s) while matches are active; "
                        f"exiting cleanly so queued workflow shift takes over seamlessly."
                    )
                    break
                # Wait up to poll_interval seconds for next 10s tick
                tick_used = time.monotonic() - now
                sleep_sec = max(2.0, poll_interval - tick_used)
                time.sleep(sleep_sec)
            else:
                consecutive_idle_checks += 1
                # Double-check with fresh DB poll before exiting after a live session
                if seen_live_urls and consecutive_idle_checks < 3:
                    print(
                        f"[worker] All matches appear finished (confirm {consecutive_idle_checks}/3); "
                        f"waiting 12s to be 100% sure..."
                    )
                    time.sleep(12)
                    try:
                        pending_res = call_ktff_sync(
                            supabase_url, service_key, {"mode": "pending-details"}, timeout=25
                        )
                        last_pending_poll_at = time.monotonic()
                    except Exception:
                        pass
                    continue
                print(
                    f"[worker] All live matches confirmed finished & backlog synced "
                    f"(elapsed={int(elapsed)}s, loops={loop_count}). Exiting cleanly."
                )
                break


def main() -> int:
    check_only = "--check-only" in sys.argv
    supabase_url, service_key = get_config()

    live_html = fetch_direct_html(f"{KTFF_BASE}/canli-maclar", timeout=10)
    live_cards = parse_live_matches_page(live_html)

    pending_res = call_ktff_sync(supabase_url, service_key, {"mode": "pending-details"}, timeout=25)
    pending = pending_res.get("pending") if isinstance(pending_res, dict) else []
    if not isinstance(pending, list):
        pending = []

    has_live = len(live_cards) > 0 or bool(pending_res.get("hasLiveMatches"))
    has_starting_soon = bool(pending_res.get("hasStartingSoon"))
    has_work = has_live or has_starting_soon or len(pending) > 0

    print(
        f"[worker] Precheck: ktffLive={len(live_cards)}, dbLive={pending_res.get('liveCount', 0)}, "
        f"startingSoon={pending_res.get('startingSoonCount', 0)}, pending={len(pending)}, hasWork={has_work}"
    )
    write_github_output("has_work", "true" if has_work else "false")
    write_github_output("has_live", "true" if (has_live or has_starting_soon) else "false")
    write_github_output("pending_count", str(len(pending)))

    if check_only or not has_work:
        return 0

    run_browser_worker(pending_res, live_cards, supabase_url, service_key)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
