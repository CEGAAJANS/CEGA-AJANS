#!/usr/bin/env python3
"""
KTFF Match Detail Worker for GitHub Actions.
1) --check-only uses stdlib urllib (0 installs) to check if ktff-sync has pending matches.
2) When work exists, runs a real headless Chrome UC session (via Xvfb) once to clear Cloudflare
   on ktff.org/maclar/*, fetches summary/events/information/lineups HTML, and posts raw HTML back
   to ktff-sync (mode=ingest-detail) for parsing & DB upsert.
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


def call_ktff_sync(supabase_url: str, service_key: str, payload: dict[str, Any], timeout: int = 35) -> dict[str, Any]:
    endpoint = f"{supabase_url}/functions/v1/ktff-sync"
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


def strip_url_hash(url: str) -> str:
    return url.split("#", 1)[0].strip()


def run_browser_worker(pending: list[dict[str, Any]], supabase_url: str, service_key: str) -> None:
    from seleniumbase import SB  # type: ignore

    max_matches = int(os.environ.get("MAX_MATCHES_PER_RUN") or "10")
    targets = pending[:max_matches]
    print(f"[worker] Starting browser sync for {len(targets)} match(es)...")

    processed = 0
    updated = 0
    cf_ready = False

    def wait_for_match_page(sb: Any) -> str:
        for attempt in range(5):
            html = sb.get_page_source()
            if not is_cloudflare_blocked(html):
                return html
            if attempt in (1, 3):
                try:
                    sb.uc_gui_click_captcha()
                except Exception:
                    pass
            time.sleep(3)
        return sb.get_page_source()

    def fetch_via_browser(sb: Any, url: str) -> str:
        nonlocal cf_ready
        if cf_ready:
            try:
                html = sb.execute_async_script(
                    """
                    const targetUrl = arguments[0];
                    const done = arguments[arguments.length - 1];
                    fetch(targetUrl, { credentials: 'include' })
                      .then(r => r.ok ? r.text() : '')
                      .then(t => done(t || ''))
                      .catch(() => done(''));
                    """,
                    url,
                )
                if isinstance(html, str) and not is_cloudflare_blocked(html):
                    return html
            except Exception:
                pass

        try:
            sb.uc_open_with_reconnect(url, 4)
            html = wait_for_match_page(sb)
            if not is_cloudflare_blocked(html):
                cf_ready = True
                return html
        except Exception as exc:
            print(f"[worker] Failed opening {url}: {exc}")
        return ""

    with SB(uc=True, xvfb=True, headless=False) as sb:
        for item in targets:
            match_id = str(item.get("id") or "").strip()
            base_url = strip_url_hash(str(item.get("match_url") or ""))
            if not match_id or not base_url:
                continue

            print(f"[worker] Fetching match {match_id}: {base_url}")
            summary_html = ""
            events_html = ""
            info_html = ""
            lineups_html = ""

            if item.get("needSummary", True):
                summary_html = fetch_via_browser(sb, base_url)
            if item.get("needEvents", True):
                events_html = fetch_via_browser(sb, f"{base_url}?tab=events")
            if item.get("needInfo", True):
                info_html = fetch_via_browser(sb, f"{base_url}?tab=information")
            if item.get("needLineups", True):
                lineups_html = fetch_via_browser(sb, f"{base_url}?tab=lineups")

            if not any([summary_html, events_html, info_html, lineups_html]):
                print(f"[worker] Match {match_id}: Cloudflare did not clear on this runner.")
                processed += 1
                continue

            res = call_ktff_sync(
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
            processed += 1
            if res.get("ok"):
                updated += 1
            print(f"[worker] Match {match_id} ingested: {json.dumps(res, ensure_ascii=False)}")

    print(f"[worker] Finished: processed={processed}, updated={updated}")


def main() -> int:
    check_only = "--check-only" in sys.argv
    supabase_url, service_key = get_config()

    res = call_ktff_sync(supabase_url, service_key, {"mode": "pending-details"})
    pending = res.get("pending") if isinstance(res, dict) else None
    if not isinstance(pending, list):
        pending = []

    print(f"[worker] Pending detail matches: {len(pending)}")
    write_github_output("has_work", "true" if len(pending) > 0 else "false")
    write_github_output("pending_count", str(len(pending)))

    if check_only or len(pending) == 0:
        return 0

    run_browser_worker(pending, supabase_url, service_key)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
