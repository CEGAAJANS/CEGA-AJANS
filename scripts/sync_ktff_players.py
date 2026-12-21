#!/usr/bin/env python3
"""
KTFF Weekly Player Directory & Transfer Sync
--------------------------------------------
Crawls https://ktff.org/bilgi-bankasi/futbolcular + Supabase match lineups/scorers,
detects:
  1. New players not yet in public/data/ktff-players.json
  2. Existing players whose photoUrl, currentClub, licenseNo, nationality, or name changed
  3. Stale entries older than 7 days (configurable via --refresh-days)

Then fetches each changed/new player's full KTFF profile & ?tab=movements transfer
history concurrently and updates public/data/ktff-players.json cleanly.
"""

from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
import html as html_lib
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

KTFF_BASE = "https://ktff.org"
DEFAULT_SUPABASE_URL = "https://vgnwzczkskytuozuducz.supabase.co"
DEFAULT_SUPABASE_ANON = (
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9."
    "eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZnbnd6Y3prc2t5dHVvenVkdWN6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUyNDQ0MzgsImV4cCI6MjExMDgyMDQzOH0."
    "oTa1ODNgDTfT2GBcZNgBR4Ep_d_N_BEQUq5RQws7QUo"
)

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7",
}

REPO_ROOT = Path(__file__).resolve().parent.parent
PLAYERS_JSON_PATH = REPO_ROOT / "public" / "data" / "ktff-players.json"


def strip_tags(raw: str) -> str:
    cleaned = re.sub(r"<[^>]+>", " ", html_lib.unescape(raw))
    return re.sub(r"\s+", " ", cleaned).strip()


def normalize_tr(raw: str) -> str:
    s = re.sub(r"\([^)]*\)", " ", raw or "")
    s = s.replace("İ", "i").replace("I", "ı").lower()
    for src, dst in (("ğ", "g"), ("ü", "u"), ("ş", "s"), ("ı", "i"), ("ö", "o"), ("ç", "c")):
        s = s.replace(src, dst)
    s = re.sub(r"[^a-z0-9\s]", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def fetch_html(url: str, timeout: int = 12, retries: int = 2) -> str:
    for attempt in range(retries + 1):
        try:
            req = urllib.request.Request(url, headers=HEADERS)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read().decode("utf-8", errors="replace")
        except Exception:
            if attempt < retries:
                time.sleep(0.4 * (attempt + 1))
    return ""


def parse_directory_page(page_html: str) -> tuple[list[dict[str, Any]], bool]:
    candidates: list[dict[str, Any]] = []
    chunks = re.split(
        r"<article[^>]*class=[\"'][^\"']*players-directory__item[^\"']*[\"'][^>]*>",
        page_html,
        flags=re.IGNORECASE,
    )[1:]

    for chunk in chunks:
        end_idx = chunk.find("</article>")
        body = chunk[:end_idx] if end_idx >= 0 else chunk

        url_m = re.search(
            r"href=[\"'](https?://ktff\.org/bilgi-bankasi/futbolcular/(\d+)|/bilgi-bankasi/futbolcular/(\d+))[\"']",
            body,
            re.IGNORECASE,
        )
        if not url_m:
            continue
        pid = url_m.group(2) or url_m.group(3) or ""
        if not pid:
            continue
        url = url_m.group(1) if url_m.group(1).startswith("http") else f"{KTFF_BASE}{url_m.group(1)}"

        name_m = re.search(
            r"<h2[^>]*class=[\"'][^\"']*players-directory__name[^\"']*[\"'][^>]*>([\s\S]*?)</h2>",
            body,
            re.IGNORECASE,
        )
        full_name = strip_tags(name_m.group(1)) if name_m else ""
        if not full_name:
            continue

        photo_url = None
        img_m = re.search(r"<img([^>]*)>", body, re.IGNORECASE)
        if img_m:
            attrs = img_m.group(1)
            is_fallback = bool(re.search(r"players-directory__photo--fallback|site-logo|placeholder", attrs, re.I))
            src_m = re.search(r"src=[\"']([^\"']+)[\"']", attrs, re.I)
            if not is_fallback and src_m and src_m.group(1):
                src = src_m.group(1)
                photo_url = src if src.startswith("http") else f"{KTFF_BASE}{src}"

        license_no = ""
        nationality = ""
        current_club = ""
        facts_m = re.search(
            r"<div[^>]*class=[\"'][^\"']*players-directory__facts[^\"']*[\"'][^>]*>([\s\S]*?)</div>",
            body,
            re.IGNORECASE,
        )
        if facts_m:
            for sp_attrs, sp_body in re.findall(r"<span([^>]*)>([\s\S]*?)</span>", facts_m.group(1), re.I):
                val = strip_tags(sp_body)
                if not val:
                    continue
                if "players-directory__club" in sp_attrs or "fa-shield-alt" in sp_body:
                    current_club = val
                elif "fa-id-card" in sp_body or re.match(r"^\d{3,9}$", val):
                    license_no = val
                elif "fa-globe" in sp_body:
                    nationality = val

        candidates.append(
            {
                "id": pid,
                "ktffUrl": url,
                "fullName": full_name,
                "photoUrl": photo_url,
                "licenseNo": license_no,
                "nationality": nationality,
                "currentClub": current_club,
            }
        )

    has_next = bool(re.search(r'rel=["\']next["\']', page_html, re.IGNORECASE))
    return candidates, has_next


def parse_profile_and_movements(
    candidate: dict[str, Any], overview_html: str, movements_html: str
) -> dict[str, Any]:
    full_name = candidate["fullName"]
    name_m = re.search(
        r"<h1[^>]*class=[\"'][^\"']*player-profile-name[^\"']*[\"'][^>]*>([\s\S]*?)</h1>",
        overview_html,
        re.IGNORECASE,
    )
    if name_m:
        full_name = strip_tags(name_m.group(1)) or full_name

    photo_url = candidate.get("photoUrl")
    hero_img_m = re.search(
        r"<img[^>]*class=[\"'][^\"']*player-profile-photo[^\"']*[\"'][^>]*>",
        overview_html,
        re.IGNORECASE,
    )
    if hero_img_m:
        tag = hero_img_m.group(0)
        is_fallback = bool(re.search(r"fallback|site-logo|placeholder", tag, re.I))
        src_m = re.search(r"src=[\"']([^\"']+)[\"']", tag, re.I)
        if is_fallback:
            photo_url = None
        elif src_m and src_m.group(1):
            src = src_m.group(1)
            photo_url = src if src.startswith("http") else f"{KTFF_BASE}{src}"

    status_m = re.search(
        r"<span[^>]*class=[\"'][^\"']*player-profile-status[^\"']*[\"'][^>]*>([\s\S]*?)</span>",
        overview_html,
        re.IGNORECASE,
    )
    status = strip_tags(status_m.group(1)) if status_m else None

    license_no = candidate.get("licenseNo") or ""
    nationality = candidate.get("nationality") or None
    current_club = candidate.get("currentClub") or ""
    birth_date = None
    birth_place = None
    gender = None
    positions = None

    for dt_raw, dd_raw in re.findall(
        r"<div[^>]*class=[\"'][^\"']*player-profile-meta__item[^\"']*[\"'][^>]*>\s*<dt[^>]*>([\s\S]*?)</dt>\s*<dd[^>]*>([\s\S]*?)</dd>\s*</div>",
        overview_html,
        re.IGNORECASE,
    ):
        label = strip_tags(dt_raw).lower()
        val = strip_tags(dd_raw)
        if not val or val == "-":
            continue
        if "lisans" in label:
            license_no = val
        elif "uyruk" in label:
            nationality = val
        elif "kulüp" in label or "kulup" in label:
            current_club = val
        elif "doğum tarihi" in label or "dogum tarihi" in label:
            birth_date = val
        elif "doğum yeri" in label or "dogum yeri" in label:
            birth_place = val
        elif "cinsiyet" in label:
            gender = val
        elif "mevki" in label:
            positions = val

    season_stats: list[dict[str, Any]] = []
    stat_m = re.search(
        r"<caption[^>]*>\s*Sezon İstatistikleri\s*</caption>[\s\S]*?<tbody>([\s\S]*?)</tbody>",
        overview_html,
        re.IGNORECASE,
    )
    if stat_m:
        for row_html in re.findall(r"<tr>([\s\S]*?)</tr>", stat_m.group(1), re.I):
            s_m = re.search(r"<th[^>]*>([\s\S]*?)</th>", row_html, re.I)
            tds = re.findall(r"<td[^>]*>([\s\S]*?)</td>", row_html, re.I)
            if s_m and len(tds) >= 3:
                season_stats.append(
                    {
                        "season": strip_tags(s_m.group(1)),
                        "goals": int(strip_tags(tds[0]) or 0) if strip_tags(tds[0]).isdigit() else 0,
                        "yellowCards": int(strip_tags(tds[1]) or 0) if strip_tags(tds[1]).isdigit() else 0,
                        "redCards": int(strip_tags(tds[2]) or 0) if strip_tags(tds[2]).isdigit() else 0,
                    }
                )

    transfers: list[dict[str, Any]] = []
    mov_source = movements_html or overview_html
    mov_chunks = re.split(
        r"<article[^>]*class=[\"'][^\"']*player-data-row--movement[^\"']*[\"'][^>]*>",
        mov_source,
        flags=re.IGNORECASE,
    )[1:]
    for chunk in mov_chunks:
        cut = chunk.find("</article>")
        body = chunk[:cut] if cut >= 0 else chunk
        date_m = re.search(
            r"<div[^>]*class=[\"'][^\"']*player-data-date[^\"']*[\"'][^>]*>\s*<strong[^>]*>([\s\S]*?)</strong>\s*<span[^>]*>([\s\S]*?)</span>",
            body,
            re.IGNORECASE,
        )
        date_str = strip_tags(date_m.group(1)) if date_m else ""
        season_str = strip_tags(date_m.group(2)) if date_m else ""
        clubs = [
            strip_tags(c)
            for c in re.findall(
                r"<div[^>]*class=[\"'][^\"']*player-data-primary[^\"']*[\"'][^>]*>\s*<strong[^>]*>([\s\S]*?)</strong>",
                body,
                re.IGNORECASE,
            )
        ]
        badge_m = re.search(
            r"<span[^>]*class=[\"'][^\"']*player-data-badge[^\"']*[\"'][^>]*>([\s\S]*?)</span>",
            body,
            re.IGNORECASE,
        )
        t_type = strip_tags(badge_m.group(1)) if badge_m else ""
        from_club = clubs[0] if len(clubs) > 0 else ""
        to_club = clubs[1] if len(clubs) > 1 else ""
        if season_str or from_club or to_club:
            item: dict[str, Any] = {
                "season": season_str,
                "fromClub": from_club,
                "toClub": to_club,
                "type": t_type,
            }
            if date_str:
                item["date"] = date_str
            transfers.append(item)

    if not transfers:
        reg_m = re.search(
            r"id=[\"']player-license-history[\"'][\s\S]*?<tbody>([\s\S]*?)</tbody>",
            overview_html,
            re.IGNORECASE,
        )
        if reg_m:
            for tr in re.findall(r"<tr[^>]*>([\s\S]*?)</tr>", reg_m.group(1), re.I):
                tds = [strip_tags(td) for td in re.findall(r"<td[^>]*>([\s\S]*?)</td>", tr, re.I)]
                if len(tds) >= 4 and tds[0] and tds[1]:
                    item = {
                        "season": tds[0],
                        "fromClub": "",
                        "toClub": tds[1],
                        "type": tds[2] if tds[2] and tds[2] != "-" else "Lisans Kaydı",
                    }
                    if tds[3]:
                        item["date"] = tds[3]
                    transfers.append(item)

    record: dict[str, Any] = {
        "id": str(candidate["id"]),
        "fullName": full_name,
        "licenseNo": license_no,
        "currentClub": current_club,
        "transfers": transfers,
        "ktffUrl": candidate["ktffUrl"],
        "lastSyncedAt": datetime.now(timezone.utc).isoformat(),
    }
    if nationality:
        record["nationality"] = nationality
    if birth_date:
        record["birthDate"] = birth_date
    if birth_place:
        record["birthPlace"] = birth_place
    if gender:
        record["gender"] = gender
    if positions:
        record["positions"] = positions
    if status:
        record["status"] = status
    if photo_url:
        record["photoUrl"] = photo_url
    if season_stats:
        record["seasonStats"] = season_stats
    return record


def fetch_player_full(candidate: dict[str, Any]) -> dict[str, Any] | None:
    pid = candidate["id"]
    overview = fetch_html(f"{KTFF_BASE}/bilgi-bankasi/futbolcular/{pid}")
    if not overview:
        return None
    movements = fetch_html(f"{KTFF_BASE}/bilgi-bankasi/futbolcular/{pid}?tab=movements")
    return parse_profile_and_movements(candidate, overview, movements)


def collect_active_directory(max_pages: int) -> dict[str, dict[str, Any]]:
    """Crawl paginated https://ktff.org/bilgi-bankasi/futbolcular?status=active pages."""
    found: dict[str, dict[str, Any]] = {}
    page = 1
    batch_size = 8

    while page <= max_pages:
        batch_pages = list(range(page, min(max_pages + 1, page + batch_size)))
        batch_results: dict[int, tuple[list[dict[str, Any]], bool]] = {}

        with ThreadPoolExecutor(max_workers=batch_size) as pool:
            futures = {
                pool.submit(
                    fetch_html,
                    f"{KTFF_BASE}/bilgi-bankasi/futbolcular?status=active&page={p}",
                ): p
                for p in batch_pages
            }
            for fut in as_completed(futures):
                p = futures[fut]
                html_text = fut.result()
                batch_results[p] = parse_directory_page(html_text) if html_text else ([], False)

        stop_after = False
        for p in batch_pages:
            items, has_next = batch_results.get(p, ([], False))
            if not items:
                stop_after = True
                break
            for item in items:
                found[item["id"]] = item
            if not has_next:
                stop_after = True
                break

        if stop_after:
            break
        page += batch_size

    return found


def collect_supabase_match_players() -> list[tuple[str, str]]:
    """Collect active player names from Supabase matches + top_scorers so even non-directory names sync."""
    supa_url = (os.environ.get("SUPABASE_URL") or DEFAULT_SUPABASE_URL).strip().rstrip("/")
    supa_key = (
        os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
        or os.environ.get("VITE_SUPABASE_ANON_KEY")
        or DEFAULT_SUPABASE_ANON
    ).strip()

    seen: dict[str, tuple[str, str]] = {}

    def add_name(name: str | None, club: str = "") -> None:
        if not name:
            return
        cleaned = re.sub(r"\([^)]*\)", "", name).strip()
        if len(cleaned) < 4:
            return
        key = normalize_tr(cleaned)
        if key and key not in seen:
            seen[key] = (cleaned, club.strip())

    def get_json(path: str) -> Any:
        req = urllib.request.Request(
            f"{supa_url}/rest/v1/{path}",
            headers={"apikey": supa_key, "Authorization": f"Bearer {supa_key}"},
        )
        try:
            with urllib.request.urlopen(req, timeout=12) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except Exception:
            return []

    scorers = get_json("top_scorers?select=player_name,team_name&limit=1000")
    if isinstance(scorers, list):
        for row in scorers:
            add_name(row.get("player_name"), row.get("team_name") or "")

    matches = get_json(
        "matches?select=home_team,away_team,events,lineups&order=updated_at.desc&limit=400"
    )
    if isinstance(matches, list):
        for m in matches:
            home_team = m.get("home_team") or ""
            away_team = m.get("away_team") or ""
            events = m.get("events") or []
            if isinstance(events, list):
                for ev in events:
                    side = ev.get("side")
                    club = home_team if side == "home" else away_team if side == "away" else ""
                    add_name(ev.get("player"), club)
                    add_name(ev.get("playerIn"), club)
                    add_name(ev.get("playerOut"), club)
            lineups = m.get("lineups") or {}
            if isinstance(lineups, dict):
                for side_key, club in (("home", home_team), ("away", away_team)):
                    side_obj = lineups.get(side_key) or {}
                    for group_key in ("starting", "substitutes"):
                        for p in side_obj.get(group_key) or []:
                            add_name(p.get("name"), club)

    return list(seen.values())


def resolve_missing_by_search(
    match_players: list[tuple[str, str]], known_by_norm_name: set[str]
) -> list[dict[str, Any]]:
    targets = [(n, c) for (n, c) in match_players if normalize_tr(n) not in known_by_norm_name]
    if not targets:
        return []

    def search_one(name: str, club: str) -> dict[str, Any] | None:
        q = urllib.parse.urlencode({"q": name})
        html_text = fetch_html(f"{KTFF_BASE}/bilgi-bankasi/futbolcular?{q}", timeout=10, retries=1)
        if not html_text:
            return None
        items, _ = parse_directory_page(html_text)
        if not items:
            return None
        name_norm = normalize_tr(name)
        club_norm = normalize_tr(club)
        best = None
        best_score = -1
        for cand in items:
            c_norm = normalize_tr(cand["fullName"])
            score = 100 if c_norm == name_norm else 0
            if score == 0:
                tokens = name_norm.split()
                c_tokens = c_norm.split()
                shared = sum(1 for t in tokens if t in c_tokens)
                if shared == 0:
                    continue
                score = shared * 15
            if club_norm and normalize_tr(cand.get("currentClub", "")):
                cc = normalize_tr(cand.get("currentClub", ""))
                if cc == club_norm or club_norm in cc or cc in club_norm:
                    score += 35
            if score > best_score:
                best_score = score
                best = cand
        return best

    resolved: dict[str, dict[str, Any]] = {}
    with ThreadPoolExecutor(max_workers=8) as pool:
        futures = [pool.submit(search_one, n, c) for n, c in targets]
        for fut in as_completed(futures):
            cand = fut.result()
            if cand:
                resolved[cand["id"]] = cand
    return list(resolved.values())


def is_stale_or_changed(
    existing: dict[str, Any] | None,
    candidate: dict[str, Any],
    refresh_days: float,
    force_all: bool,
) -> bool:
    if force_all or existing is None:
        return True

    # Refresh automatically if photo, club, license number, nationality, or name changed
    for key in ("fullName", "licenseNo", "currentClub", "photoUrl", "nationality"):
        if (existing.get(key) or "") != (candidate.get(key) or ""):
            return True

    last_raw = existing.get("lastSyncedAt")
    if not last_raw:
        return True
    try:
        dt = datetime.fromisoformat(last_raw.replace("Z", "+00:00"))
        age_days = (datetime.now(timezone.utc) - dt).total_seconds() / 86400.0
        return age_days >= max(0.5, refresh_days - 0.5)
    except Exception:
        return True


def main() -> int:
    parser = argparse.ArgumentParser(description="Sync KTFF player database to public/data/ktff-players.json")
    parser.add_argument("--max-pages", type=int, default=400, help="Max directory pages to scan")
    parser.add_argument("--refresh-days", type=float, default=7.0, help="Max age before full profile refresh")
    parser.add_argument("--limit", type=int, default=0, help="Optional cap on full profile refreshes per run")
    parser.add_argument("--force-all", action="store_true", help="Force full re-fetch for all players")
    parser.add_argument("--match-only", action="store_true", help="Only sync players appearing in matches/top_scorers")
    args = parser.parse_args()

    existing_list: list[dict[str, Any]] = []
    if PLAYERS_JSON_PATH.exists():
        try:
            raw = json.loads(PLAYERS_JSON_PATH.read_text(encoding="utf-8"))
            if isinstance(raw, list):
                existing_list = [r for r in raw if isinstance(r, dict) and r.get("id")]
        except Exception:
            existing_list = []

    by_id: dict[str, dict[str, Any]] = {str(r["id"]): r for r in existing_list}
    print(f"[ktff-players] Loaded {len(by_id)} existing records.")

    candidates_by_id: dict[str, dict[str, Any]] = {}
    if not args.match_only:
        print(f"[ktff-players] Scanning active KTFF directory (up to {args.max_pages} pages)...")
        candidates_by_id = collect_active_directory(args.max_pages)
        print(f"[ktff-players] Found {len(candidates_by_id)} active players in directory.")

    known_norm_names = {normalize_tr(c["fullName"]) for c in candidates_by_id.values()} | {
        normalize_tr(r.get("fullName", "")) for r in by_id.values()
    }
    if args.match_only or args.limit == 0:
        match_players = collect_supabase_match_players()
        print(f"[ktff-players] Collected {len(match_players)} unique players from live matches & scorers.")
        if args.limit > 0:
            match_players = match_players[: args.limit]
        extra_candidates = resolve_missing_by_search(match_players, known_norm_names)
        for c in extra_candidates:
            candidates_by_id.setdefault(c["id"], c)
        if extra_candidates:
            print(f"[ktff-players] Resolved {len(extra_candidates)} additional match/scorer players.")

    to_refresh: list[dict[str, Any]] = []
    for pid, cand in candidates_by_id.items():
        if is_stale_or_changed(by_id.get(pid), cand, args.refresh_days, args.force_all):
            to_refresh.append(cand)

    if args.limit > 0 and len(to_refresh) > args.limit:
        to_refresh = to_refresh[: args.limit]

    print(f"[ktff-players] Refreshing full profile & transfers for {len(to_refresh)} players...")
    PLAYERS_JSON_PATH.parent.mkdir(parents=True, exist_ok=True)
    updated_count = 0
    if to_refresh:
        with ThreadPoolExecutor(max_workers=12) as pool:
            futures = {pool.submit(fetch_player_full, cand): cand for cand in to_refresh}
            for fut in as_completed(futures):
                rec = fut.result()
                if rec:
                    by_id[str(rec["id"])] = rec
                    updated_count += 1
                    if updated_count % 100 == 0:
                        merged_partial = sorted(
                            by_id.values(),
                            key=lambda r: (r.get("fullName") or "", str(r.get("id") or "")),
                        )
                        PLAYERS_JSON_PATH.write_text(
                            json.dumps(merged_partial, ensure_ascii=False, separators=(",", ":")),
                            encoding="utf-8",
                        )
                        print(f"[ktff-players] Checkpoint saved ({updated_count}/{len(to_refresh)})...")

    merged = sorted(by_id.values(), key=lambda r: (r.get("fullName") or "", str(r.get("id") or "")))
    PLAYERS_JSON_PATH.write_text(
        json.dumps(merged, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    print(f"[ktff-players] Saved {len(merged)} total players ({updated_count} newly added/updated).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
