#!/usr/bin/env python3
"""
KTFF Continuous 10-Second Live Match & Detail Worker (GitHub Actions - Camoufox Fail-Fast)
------------------------------------------------------------------------------------------
1) --check-only mode (fast ~2s, zero installs):
   Checks https://ktff.org/canli-maclar + ktff-sync?mode=pending-details.
   Exits cleanly if there are no live matches, no matches starting within 25m,
   and no pending detail enrichments.
2) Live / Detail mode:
   - Opens ONE anti-detect Camoufox Firefox session (Xvfb + humanize), solves
     Cloudflare Turnstile/JS challenge once, and reuses the cf_clearance session
     for parallel in-browser fetches (6+ URLs in ~1-2s).
   - FAIL-FAST PROTECTION: If Cloudflare blocks the runner's datacenter IP on
     the first seed URL (~25s), aborts immediately instead of looping 24 URLs
     for 9+ minutes!
   - When Cloudflare clears, enriches backlog matches AND stays alive at 10s
     intervals during live matches (90'+ET+Penalties) + post-match confirmation.
"""

from __future__ import annotations

import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any


DEFAULT_SUPABASE_URL = "https://vgnwzczkskytuozuducz.supabase.co"
KTFF_BASE = "https://ktff.org"
USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:135.0) "
    "Gecko/20100101 Firefox/135.0"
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


def parse_proxy_config() -> dict[str, str] | None:
    raw = (os.environ.get("KTFF_PROXY_SERVER") or "").strip()
    if not raw:
        return None
    env_user = (os.environ.get("KTFF_PROXY_USERNAME") or "").strip()
    env_pass = (os.environ.get("KTFF_PROXY_PASSWORD") or "").strip()

    # Handle host:port:username:password format (common in proxy dashboards)
    if "://" not in raw and raw.count(":") == 3 and "@" not in raw:
        host, port, u, p = raw.split(":", 3)
        scheme = "socks5" if str(port).strip() in ("12324", "1080", "1081") else "http"
        cfg: dict[str, str] = {"server": f"{scheme}://{host}:{port}"}
        if env_user or u:
            cfg["username"] = env_user or u
        if env_pass or p:
            cfg["password"] = env_pass or p
        return cfg

    normalized = raw if "://" in raw else f"http://{raw}"
    parsed = urllib.parse.urlparse(normalized)
    scheme = parsed.scheme or "http"
    host = parsed.hostname or ""
    if "://" not in raw and parsed.port in (12324, 1080, 1081):
        scheme = "socks5"
    port = f":{parsed.port}" if parsed.port else ""
    if not host:
        return {"server": raw}

    cfg = {"server": f"{scheme}://{host}{port}"}
    u = env_user or urllib.parse.unquote(parsed.username or "")
    p = env_pass or urllib.parse.unquote(parsed.password or "")
    if u:
        cfg["username"] = u
    if p:
        cfg["password"] = p
    return cfg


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


def is_real_cf_challenge(html: str) -> bool:
    """True only when Cloudflare explicitly serves an interstitial/challenge page."""
    if not html:
        return False
    return bool(
        re.search(
            r"cf-browser-verification|Just a moment\.\.\.|Attention Required! \| Cloudflare|challenges\.cloudflare\.com|Enable JavaScript and cookies to continue",
            html,
            re.IGNORECASE,
        )
    )


def is_cloudflare_blocked(html: str) -> bool:
    if not html or len(html) < 500:
        return True
    return is_real_cf_challenge(html)


def run_browser_worker(
    initial_pending_res: dict[str, Any],
    initial_live_cards: dict[str, dict[str, Any]],
    supabase_url: str,
    service_key: str,
    run_backlog: bool = True,
) -> None:
    from camoufox.sync_api import Camoufox  # type: ignore

    poll_interval = max(8, int(os.environ.get("POLL_INTERVAL_SECONDS") or "10"))
    # Up to 195 minutes (~3h15m) per shift — covers full 90'+HT+ET+Penalties!
    max_runtime = max(300, int(os.environ.get("MAX_RUNTIME_SECONDS") or "11700"))
    started_at = time.monotonic()

    cf_ready = False
    ever_cf_ready = False
    cf_recovery_failures = 0
    cf_hard_blocked = False

    def try_click_turnstile(page: Any) -> bool:
        # 1) Best method for Cloudflare Managed Challenge (iframe lives inside Shadow DOM):
        #    Iterate page.frames and read frame.frame_element().bounding_box().
        try:
            for frame in page.frames:
                furl = (frame.url or "").lower()
                if "challenges.cloudflare.com" in furl or "turnstile" in furl:
                    try:
                        frame_el = frame.frame_element()
                        box = frame_el.bounding_box()
                        if box and box.get("width", 0) > 20 and box.get("height", 0) > 20:
                            tx = box["x"] + (
                                28.0 if box["width"] > 90 else box["width"] / 2.0
                            )
                            ty = box["y"] + box["height"] / 2.0
                            print(
                                f"[worker] Clicking Turnstile frame_element box=({int(box['x'])},{int(box['y'])},{int(box['width'])}x{int(box['height'])}) -> ({int(tx)},{int(ty)})"
                            )
                            page.mouse.move(tx, ty)
                            time.sleep(0.25)
                            page.mouse.click(tx, ty)
                            return True
                    except Exception:
                        pass
                    try:
                        checkbox = frame.locator("input[type='checkbox'], .cb-i, label").first
                        if checkbox.count() > 0:
                            checkbox.click(timeout=2000)
                            print("[worker] Clicked Turnstile checkbox via frame.locator.")
                            return True
                    except Exception:
                        pass
        except Exception:
            pass

        # 2) Fallback: light-DOM widget selectors
        for selector in (
            "iframe[src*='challenges.cloudflare.com']",
            "iframe[src*='turnstile']",
            "div.cf-turnstile",
        ):
            try:
                loc = page.locator(selector).first
                if loc.count() > 0:
                    box = loc.bounding_box()
                    if box and box.get("width", 0) > 20 and box.get("height", 0) > 20:
                        tx = box["x"] + (
                            28.0 if box["width"] > 90 else box["width"] / 2.0
                        )
                        ty = box["y"] + box["height"] / 2.0
                        print(
                            f"[worker] Clicking Turnstile {selector} -> ({int(tx)},{int(ty)})"
                        )
                        page.mouse.move(tx, ty)
                        time.sleep(0.25)
                        page.mouse.click(tx, ty)
                        return True
            except Exception:
                pass
        return False

    def wait_for_match_page(page: Any, max_wait_s: float = 40.0) -> str:
        deadline = time.monotonic() + max_wait_s
        attempt = 0
        # Let Cloudflare JS challenge & Turnstile widget finish mounting before clicking
        time.sleep(4.5)
        while time.monotonic() < deadline:
            attempt += 1
            try:
                html = page.content()
            except Exception:
                html = ""
            if html and not is_cloudflare_blocked(html):
                return html
            # Click gently every ~7.5s (attempts 1, 4, 7, 10) so we don't interrupt "Verifying..."
            if attempt in (1, 4, 7, 10):
                try_click_turnstile(page)
            time.sleep(2.5)
        try:
            return page.content()
        except Exception:
            return ""

    def ensure_cf_session(page: Any, seed_url: str) -> str:
        nonlocal cf_ready, ever_cf_ready, cf_recovery_failures, cf_hard_blocked
        if not seed_url or cf_hard_blocked:
            return ""
        last_title = ""
        last_len = 0
        frame_urls: list[str] = []
        max_attempts = 3 if ever_cf_ready else 2
        for recover_try in range(1, max_attempts + 1):
            try:
                if recover_try > 1:
                    print(
                        f"[worker] CF recovery retry {recover_try}/{max_attempts} after 8s backoff on {seed_url}"
                    )
                    time.sleep(8)
                    try:
                        page.goto("about:blank", timeout=10000)
                    except Exception:
                        pass
                else:
                    print(f"[worker] Opening Camoufox session on seed URL: {seed_url}")
                page.goto(seed_url, wait_until="domcontentloaded", timeout=35000)
                html = wait_for_match_page(page, max_wait_s=40.0)
                last_len = len(html or "")
                try:
                    last_title = (page.title() or "").strip()
                except Exception:
                    last_title = ""
                try:
                    frame_urls = [
                        (f.url or "")[:65]
                        for f in page.frames
                        if f.url and f.url != "about:blank"
                    ]
                except Exception:
                    frame_urls = []
                if html and not is_cloudflare_blocked(html):
                    cf_ready = True
                    ever_cf_ready = True
                    cf_recovery_failures = 0
                    print("[worker] Cloudflare session READY via Camoufox!")
                    return html
            except Exception as exc:
                print(
                    f"[worker] Camoufox warm-up error (try {recover_try}/{max_attempts}) for {seed_url}: {exc}"
                )

        cf_ready = False
        cf_recovery_failures += 1
        # During an active live match (after CF already worked once), tolerate up to 3 separate
        # transient recovery drops across ticks instead of exiting immediately at minute 79'!
        if ever_cf_ready and cf_recovery_failures < 3:
            print(
                f"[worker] Transient Cloudflare drop #{cf_recovery_failures}/3 mid-match "
                f"(title='{last_title[:60]}', htmlLen={last_len}). Will retry next tick without aborting!"
            )
            return ""

        cf_hard_blocked = True
        print(
            f"[worker] FAIL-FAST: Cloudflare Managed Challenge did not clear "
            f"(failures={cf_recovery_failures}, title='{last_title[:60]}', htmlLen={last_len}, "
            f"frames={frame_urls[:4]}). Exiting cleanly without burning runner minutes."
        )
        return ""

    def fetch_urls_parallel(page: Any, urls: list[str]) -> dict[str, str]:
        """Fetch up to 6 URLs in parallel inside Camoufox reusing cf_clearance (~1-2s total)."""
        nonlocal cf_ready, cf_hard_blocked
        if cf_hard_blocked:
            return {}
        unique_urls = [u for u in dict.fromkeys(urls) if u]
        if not unique_urls:
            return {}

        out: dict[str, str] = {}
        if not cf_ready:
            first_html = ensure_cf_session(page, unique_urls[0])
            if not first_html:
                return {}
            out[unique_urls[0]] = first_html

        remaining = [u for u in unique_urls if u not in out]
        if not remaining or cf_hard_blocked:
            return out

        batch_size = 6
        for i in range(0, len(remaining), batch_size):
            batch = remaining[i : i + batch_size]
            if cf_hard_blocked:
                break

            if cf_ready:
                try:
                    fetched = page.evaluate(
                        """async (targets) => {
                          const entries = await Promise.all(targets.map(async (u) => {
                            try {
                              const ctrl = new AbortController();
                              const timer = setTimeout(() => ctrl.abort(), 14000);
                              const r = await fetch(u, { credentials: 'include', cache: 'no-store', signal: ctrl.signal });
                              clearTimeout(timer);
                              if (!r.ok) return [u, r.status === 403 || r.status === 503 ? '__CF_STATUS__' + r.status : ''];
                              const t = await r.text();
                              return [u, t || ''];
                            } catch (e) {
                              return [u, ''];
                            }
                          }));
                          return Object.fromEntries(entries);
                        }""",
                        batch,
                    )
                    if isinstance(fetched, dict):
                        real_cf_triggered = False
                        for u in batch:
                            html = fetched.get(u) if isinstance(fetched.get(u), str) else ""
                            if html.startswith("__CF_STATUS__"):
                                real_cf_triggered = True
                            elif html and not is_cloudflare_blocked(html):
                                out[u] = html
                            elif is_real_cf_challenge(html):
                                real_cf_triggered = True
                        if not real_cf_triggered:
                            continue
                        print("[worker] Real Cloudflare challenge re-triggered; attempting recovery...")
                        cf_ready = False
                except Exception as exc:
                    print(f"[worker] Parallel browser fetch warning: {exc}")
                    cf_ready = False

            missing_in_batch = [u for u in batch if u not in out]
            if missing_in_batch and not cf_ready:
                recovered = ensure_cf_session(page, missing_in_batch[0])
                if not recovered:
                    break
                out[missing_in_batch[0]] = recovered
                rest = missing_in_batch[1:]
                if rest and cf_ready:
                    try:
                        fetched2 = page.evaluate(
                            """async (targets) => {
                              const entries = await Promise.all(targets.map(async (u) => {
                                try {
                                  const ctrl = new AbortController();
                                  const timer = setTimeout(() => ctrl.abort(), 14000);
                                  const r = await fetch(u, { credentials: 'include', cache: 'no-store', signal: ctrl.signal });
                                  clearTimeout(timer);
                                  if (!r.ok) return [u, ''];
                                  return [u, (await r.text()) || ''];
                                } catch (e) {
                                  return [u, ''];
                                }
                              }));
                              return Object.fromEntries(entries);
                            }""",
                            rest,
                        )
                        if isinstance(fetched2, dict):
                            for ru, rhtml in fetched2.items():
                                if isinstance(rhtml, str) and rhtml and not is_cloudflare_blocked(rhtml):
                                    out[ru] = rhtml
                    except Exception:
                        pass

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

    match_state: dict[str, dict[str, Any]] = {}
    seen_live_urls: dict[str, str] = {}
    finalize_queue: dict[str, dict[str, Any]] = {}

    pending_res = initial_pending_res
    last_pending_poll_at = time.monotonic()
    attempted_backlog_ids: set[str] = set()
    max_backlog_per_run = max(15, int(os.environ.get("MAX_BACKLOG_MATCHES") or "75"))
    consecutive_idle_checks = 0
    loop_count = 0

    headless_mode: Any = "virtual" if os.environ.get("DISPLAY") else True
    proxy_cfg = parse_proxy_config()
    camoufox_kwargs: dict[str, Any] = {
        "headless": headless_mode,
        "humanize": True,
        "disable_coop": True,
        "window": (1280, 800),
        "i_know_what_im_doing": True,
    }
    if proxy_cfg:
        camoufox_kwargs["proxy"] = proxy_cfg
        camoufox_kwargs["geoip"] = True
        print(f"[worker] Using configured KTFF_PROXY_SERVER ({proxy_cfg['server']}) with geoip=True.")

    with Camoufox(**camoufox_kwargs) as browser:
        page = browser.new_page()
        page.set_default_timeout(25000)

        while True:
            loop_count += 1
            now = time.monotonic()
            elapsed = now - started_at

            if loop_count == 1 and initial_live_cards is not None:
                live_cards = initial_live_cards
            else:
                live_html = fetch_direct_html(f"{KTFF_BASE}/canli-maclar", timeout=10)
                live_cards = parse_live_matches_page(live_html)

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

            for prev_id, prev_url in list(seen_live_urls.items()):
                if prev_id not in live_cards and prev_id not in finalize_queue:
                    print(
                        f"[worker] Match {prev_id} left /canli-maclar -> scheduling 3 post-match verification passes!"
                    )
                    finalize_queue[prev_id] = {
                        "url": prev_url,
                        "pass1_at": now + 15,
                        "pass2_at": now + 75,
                        "pass3_at": now + 180,
                        "pass1_done": False,
                        "pass2_done": False,
                        "pass3_done": False,
                    }

            for mid, card in live_cards.items():
                if card.get("match_url"):
                    seen_live_urls[mid] = card["match_url"]
                if mid in finalize_queue:
                    del finalize_queue[mid]

            fetch_plan: dict[str, dict[str, Any]] = {}
            urgent_score_changed = False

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
                        "last_events_at": -1000.0,
                        "last_events_tab_at": -1000.0,
                        "last_lineups_at": -1000.0,
                        "last_info_at": -1000.0,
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
                missing_non_goals = bool(pitem.get("missingNonGoalEvents")) if pitem else True

                tabs: set[str] = set()
                if score_changed:
                    print(
                        f"[worker] GOAL / SCORE CHANGE on match {mid}: {prev_score} -> {cur_score}! Fetching /maclar/{mid} timeline immediately."
                    )
                    tabs.add("summary")
                    tabs.add("events")
                    urgent_score_changed = True
                elif missing_goals and (now - st["last_events_at"] >= 10):
                    tabs.add("summary")
                    tabs.add("events")
                    if now - st["last_lineups_at"] >= 35:
                        tabs.add("lineups")
                elif now - st["last_events_at"] >= 25:
                    tabs.add("summary")
                    if missing_non_goals or (now - st.get("last_events_tab_at", -1000.0) >= 60):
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
                        "urgent": score_changed or missing_goals,
                    }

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
                        "last_events_at": -1000.0,
                        "last_events_tab_at": -1000.0,
                        "last_lineups_at": -1000.0,
                        "last_info_at": -1000.0,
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
                elif fjob["pass2_done"] and not fjob["pass3_done"] and now >= fjob["pass3_at"]:
                    fetch_plan[mid] = {
                        "base_url": fjob["url"],
                        "tabs": {"summary", "events", "lineups"},
                        "urgent": True,
                    }
                    fjob["pass3_done"] = True
                    finalized_this_tick.append(mid)

            backlog_queued_this_tick: list[str] = []
            if run_backlog and len(attempted_backlog_ids) < max_backlog_per_run:
                batch_limit = 15
                for pitem in pending_list:
                    mid = str(pitem.get("id") or "")
                    if (
                        not mid
                        or mid in fetch_plan
                        or mid in attempted_backlog_ids
                        or pitem.get("isLive")
                        or pitem.get("isStartingSoon")
                    ):
                        continue
                    base_url = strip_url_hash(str(pitem.get("match_url") or ""))
                    if not base_url:
                        attempted_backlog_ids.add(mid)
                        continue
                    tabs = set()
                    if pitem.get("needSummary") or pitem.get("needEvents") or pitem.get("needLineups"):
                        tabs.add("summary")
                        tabs.add("events")
                    if pitem.get("needInfo"):
                        tabs.add("info")
                    if pitem.get("needLineups"):
                        tabs.add("lineups")
                    attempted_backlog_ids.add(mid)
                    if tabs:
                        fetch_plan[mid] = {"base_url": base_url, "tabs": tabs, "urgent": False}
                        backlog_queued_this_tick.append(mid)
                    if (
                        len(backlog_queued_this_tick) >= batch_limit
                        or len(attempted_backlog_ids) >= max_backlog_per_run
                    ):
                        break

            if fetch_plan:
                url_to_job: list[tuple[str, str, str]] = []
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

                fetched_map = fetch_urls_parallel(page, [u for u, _, _ in url_to_job])

                if cf_hard_blocked:
                    print(
                        f"[worker] Exiting early in {int(time.monotonic() - started_at)}s due to hard Cloudflare block on runner IP."
                    )
                    break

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
                    if "events" in tabs_html:
                        st["last_events_tab_at"] = time.monotonic()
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
                    if (fetch_plan.get(mid, {}).get("urgent") or res.get("addedNewGoalEvents")) and res.get("ok"):
                        ingested_any_urgent = True
                    print(
                        f"[worker] Match {mid} updated ({','.join(sorted(tabs_html.keys()))}): "
                        f"ev={res.get('eventsCount')} lu={res.get('hasLineups')} ref={res.get('refereesCount')}"
                    )

                if urgent_score_changed or ingested_any_urgent or finalized_this_tick:
                    trigger_live_push_sync()

                # Refresh pending-details immediately after ingesting a backlog batch so
                # newly completed matches drop out and remaining matches slide into the top-30 window.
                if backlog_queued_this_tick and len(attempted_backlog_ids) < max_backlog_per_run:
                    try:
                        pending_res = call_ktff_sync(
                            supabase_url, service_key, {"mode": "pending-details"}, timeout=25
                        )
                        last_pending_poll_at = time.monotonic()
                        pending_list = pending_res.get("pending") if isinstance(pending_res, dict) else []
                        if not isinstance(pending_list, list):
                            pending_list = []
                    except Exception as exc:
                        print(f"[worker] post-backlog pending-details refresh warning: {exc}")

            for mid in list(finalize_queue.keys()):
                if (
                    finalize_queue[mid]["pass1_done"]
                    and finalize_queue[mid]["pass2_done"]
                    and finalize_queue[mid].get("pass3_done", True)
                ):
                    del finalize_queue[mid]

            has_unverified_finishes = len(finalize_queue) > 0
            has_backlog_remaining = (
                run_backlog
                and len(attempted_backlog_ids) < max_backlog_per_run
                and any(
                    str(p.get("id") or "")
                    and str(p.get("id") or "") not in attempted_backlog_ids
                    and not p.get("isLive")
                    and not p.get("isStartingSoon")
                    for p in pending_list
                )
            )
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
                tick_used = time.monotonic() - now
                sleep_sec = 1.0 if has_backlog_remaining else max(2.0, poll_interval - tick_used)
                time.sleep(sleep_sec)
            elif has_backlog_remaining:
                consecutive_idle_checks = 0
                if elapsed >= max_runtime:
                    print(
                        f"[worker] Reached shift handoff limit ({int(elapsed)}s) during backlog sweep; exiting cleanly."
                    )
                    break
                time.sleep(1.0)
            else:
                consecutive_idle_checks += 1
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
                    f"(attemptedBacklog={len(attempted_backlog_ids)}, elapsed={int(elapsed)}s, loops={loop_count}). Exiting cleanly."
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

    event_name = (os.environ.get("GITHUB_EVENT_NAME") or "").strip()
    is_manual_or_dispatch = event_name in ("workflow_dispatch", "repository_dispatch")
    utc_now = time.gmtime()
    is_off_hours_slot = utc_now.tm_hour <= 7 or utc_now.tm_hour >= 22
    has_urgent_backlog = int(pending_res.get("urgentBacklogCount") or 0) > 0
    # Off-hours cron runs only 1x/hour ('17 0-7,22-23 * * *'), so NEVER skip on odd hours or cron delays.
    # Daytime cron runs 4x/hour ('7,22,37,52 8-21 * * *'): run on first ~25m of every hour OR whenever
    # a Süper Lig / 1. Lig / Kıbrıs Kupası / KTFF Süper Kupa match is still missing goals/cards/subs (urgentBacklogCount > 0).
    is_scheduled_backlog_slot = (
        is_off_hours_slot
        or has_urgent_backlog
        or (utc_now.tm_min < 25)
    )

    has_live = len(live_cards) > 0 or bool(pending_res.get("hasLiveMatches"))
    has_starting_soon = bool(pending_res.get("hasStartingSoon"))
    has_backlog_work = len(pending) > 0 and (
        is_manual_or_dispatch or is_scheduled_backlog_slot or not os.environ.get("KTFF_PROXY_SERVER")
    )
    has_work = has_live or has_starting_soon or has_backlog_work

    print(
        f"[worker] Precheck: ktffLive={len(live_cards)}, dbLive={pending_res.get('liveCount', 0)}, "
        f"startingSoon={pending_res.get('startingSoonCount', 0)}, pending={len(pending)}, "
        f"urgentBacklog={pending_res.get('urgentBacklogCount', 0)}, backlogRun={has_backlog_work}, hasWork={has_work}"
    )
    write_github_output("has_work", "true" if has_work else "false")
    write_github_output("has_live", "true" if (has_live or has_starting_soon) else "false")
    write_github_output("pending_count", str(len(pending)))

    if check_only or not has_work:
        return 0

    run_browser_worker(
        pending_res,
        live_cards,
        supabase_url,
        service_key,
        run_backlog=(has_backlog_work or has_live or has_starting_soon),
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
