#!/usr/bin/env python3
"""Add (or refresh) a Sleeper season in data.js.

The 2014-2025 history was scraped from NFL.com. From 2026 the league lives on
Sleeper, so this script pulls a Sleeper league from Sleeper's public API and
merges it into the existing data.js: standings, week-by-week results and
lineups, rosters, the draft board, trades, head-to-head records, all-time
leaderboard totals and the record book.

It is safe to run again every week: anything it added on a previous run (all
data for that year) is stripped first and rebuilt from Sleeper.

Usage (from the site folder):
    python3 tools/add_sleeper_season.py              # 2026 league
    python3 tools/add_sleeper_season.py LEAGUE_ID    # another Sleeper league
"""
import json
import os
import re
import sys
import urllib.request
from collections import defaultdict
from datetime import datetime, timezone

SITE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(SITE, "data.js")
API = "https://api.sleeper.app/v1"
DEFAULT_LEAGUE = "1386891081295101952"   # ASFM 2026 on Sleeper

# Sleeper user id -> manager id used across the NFL.com history.
SLEEPER_TO_MANAGER = {
    "202173366881226752": "9017621",    # rocalvi10        -> Rodrigo
    "1154099513234194432": "12474094",  # mvedoya          -> Vedoya
    "1386493049718210560": "14491182",  # Mateoalv123      -> Matt
    "1386555221676687360": "27058254",  # hectorsilveyra   -> Hector
    "1386580614051807232": "9378328",   # albertosantos9   -> Destru
    "1386898953424891904": "12483028",  # alonsovalenzuelaa-> Pachi
    "1387170157733904384": "35264419",  # GGZ31            -> Guardado
    "1387244896737329152": "9453262",   # Marcelomtz8      -> Martinez
    "1387899026677981184": "9021082",   # GabrielHorowitz  -> Horowitz
    "1395828304317001728": "10520169",  # MarcosV49        -> Marcos
    "1396997279289708544": "12455728",  # marcelodeleonc   -> De Leon
    "1400563065304440832": "5822782",   # mauricioscott1   -> Scott
}


def get(path):
    with urllib.request.urlopen(API + path, timeout=120) as r:
        return json.load(r)


def load_data():
    txt = open(DATA, encoding="utf-8").read()
    m = re.match(r"\s*window\.LEAGUE\s*=\s*", txt)
    body = txt[m.end():].rstrip().rstrip(";")
    return json.loads(body)


def save_data(L):
    with open(DATA, "w", encoding="utf-8") as f:
        f.write("window.LEAGUE = ")
        json.dump(L, f, ensure_ascii=False, separators=(", ", ": "))
        f.write(";")


def r2(x):
    return round(float(x or 0), 2)


def strip_year(L, Y):
    """Remove everything a previous run added for year Y."""
    if Y in L["years"]:
        L["years"].remove(Y)
    for k in ("seasons", "rosters", "draftBoards", "brackets"):
        L.get(k, {}).pop(str(Y), None)
    L["matchupLineups"] = {k: v for k, v in L["matchupLineups"].items() if not k.startswith(f"{Y}-")}
    L["trades"] = [t for t in L["trades"] if t["year"] != Y]
    for m in L["managers"].values():
        if Y in m["years"]:
            m["years"].remove(Y)
        m["teams"].pop(str(Y), None)
    for key, d in L["h2h"].items():
        d["games"] = [g for g in d["games"] if g["year"] != Y]
    for key in [k for k, d in L["h2h"].items() if not d["games"]]:
        del L["h2h"][key]
    for key, d in L["h2h"].items():
        recount_h2h(d)
    for e in L["leaderboard"]:
        live = e.pop("_live", None)
        if live and live["year"] == Y:
            for f in ("wins", "losses", "draws"):
                e[f] -= live[f]
            e["pf"] = r2(e["pf"] - live["pf"])
            e["pa"] = r2(e["pa"] - live["pa"])
            e["seasons"] -= 1
            e["yearsList"] = [y for y in e["yearsList"] if y != Y]
            e["lastTeam"] = live["prevLastTeam"]
            finish_lb(e)
    before = L.get("_recordsBefore", {}).pop(str(Y), None)
    if before:   # the record book exactly as it was before this season was merged in
        L["records"] = before


def recount_h2h(d):
    d["w"] = sum(g["result"] == "W" for g in d["games"])
    d["l"] = sum(g["result"] == "L" for g in d["games"])
    d["pf"] = r2(sum(g["pf"] for g in d["games"]))
    d["pa"] = r2(sum(g["pa"] for g in d["games"]))


def finish_lb(e):
    g = e["wins"] + e["losses"] + e["draws"]
    e["winPct"] = round(e["wins"] / g, 4) if g else 0
    e["diff"] = r2(e["pf"] - e["pa"])


def main():
    league_id = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_LEAGUE
    league = get(f"/league/{league_id}")
    Y = int(league["season"])
    users = {u["user_id"]: u for u in get(f"/league/{league_id}/users")}
    rosters = {r["roster_id"]: r for r in get(f"/league/{league_id}/rosters")}
    state = get("/state/nfl")
    players = get("/players/nfl")
    print(f"Sleeper league {league['name'].strip()} {Y}: {len(rosters)} teams")

    L = load_data()
    strip_year(L, Y)

    # ---- teams --------------------------------------------------------
    img_dir = os.path.join(SITE, "images")
    team = {}   # roster_id -> {teamName, manager, logo, userId}
    for rid, r in rosters.items():
        u = users.get(r["owner_id"], {})
        uid = SLEEPER_TO_MANAGER.get(r["owner_id"])
        if not uid:
            sys.exit(f"Unknown Sleeper owner {u.get('display_name')} ({r['owner_id']}): add them to SLEEPER_TO_MANAGER")
        meta = u.get("metadata") or {}
        name = meta.get("team_name") or f"Team {u.get('display_name', rid)}"
        url = meta.get("avatar") or (f"https://sleepercdn.com/avatars/{u['avatar']}" if u.get("avatar") else None)
        logo = None
        if url:
            path = f"images/{Y}_{rid}.jpg"
            try:
                with urllib.request.urlopen(url, timeout=60) as resp:
                    open(os.path.join(SITE, path), "wb").write(resp.read())
                logo = path
            except Exception as ex:   # keep the remote image if the download fails
                print("  logo download failed:", url, ex)
                logo = url
        M = L["managers"][uid]
        team[rid] = {"teamName": name, "manager": M["display"], "logo": logo, "userId": uid}
        M["teams"][str(Y)] = {"teamName": name, "teamId": str(rid), "logo": logo, "coManager": None}
        M["years"] = sorted(set(M["years"]) | {Y})

    # ---- weekly matchups ---------------------------------------------
    season_done = league["status"] == "complete"
    cur_week = state["week"] if str(state["season"]) == str(Y) else 99
    reg_end = league["settings"]["playoff_week_start"] - 1
    last_week = reg_end if season_done else min(reg_end, cur_week - 1)
    slots = [p for p in league["roster_positions"] if p not in ("BN", "IR")]

    def pname(pid):
        p = players.get(pid, {})
        if p.get("position") == "DEF":
            return f"{p.get('first_name', '')} {p.get('last_name', '')}".strip() or pid
        return p.get("full_name") or f"{p.get('first_name', '')} {p.get('last_name', '')}".strip() or pid

    def ppos(pid):
        return players.get(pid, {}).get("position") or "?"

    def pteam(pid):
        return players.get(pid, {}).get("team") or ""

    weeks, games_played = {}, []
    player_pts = defaultdict(float)
    for w in range(1, last_week + 1):
        ms = get(f"/league/{league_id}/matchups/{w}")
        by = defaultdict(list)
        for m in ms:
            if m.get("matchup_id"):
                by[m["matchup_id"]].append(m)
            for pid, pts in (m.get("players_points") or {}).items():
                player_pts[pid] += pts or 0
        weeks[str(w)] = []
        for mid in sorted(by):
            pair = sorted(by[mid], key=lambda m: m["roster_id"])
            if len(pair) != 2:
                continue
            a, b = pair
            key = f"{Y}-{w}-{a['roster_id']}-{b['roster_id']}"
            lu = {}
            for m in pair:
                pp = m.get("players_points") or {}
                st = [{"s": slots[i] if i < len(slots) else "FLEX", "n": pname(p), "t": pteam(p), "p": r2(pp.get(p))}
                      for i, p in enumerate(m.get("starters") or []) if p and p != "0"]
                bn = [{"s": "BN", "n": pname(p), "t": pteam(p), "p": r2(pp.get(p))}
                      for p in (m.get("players") or []) if p not in (m.get("starters") or [])]
                lu[str(m["roster_id"])] = {"st": st, "bn": bn}
                for i, p in enumerate(m.get("starters") or []):
                    if p and p != "0":
                        games_played.append({"pts": r2(pp.get(p)), "year": Y, "week": w, "player": pname(p),
                                             "pos": ppos(p), "nflTeam": pteam(p), "team": team[m["roster_id"]]})
            L["matchupLineups"][key] = lu
            weeks[str(w)].append({"t1": team[a["roster_id"]], "p1": r2(a["points"]),
                                  "t2": team[b["roster_id"]], "p2": r2(b["points"]), "matchupId": key})

    # ---- standings ----------------------------------------------------
    rec = {rid: {"wins": 0, "losses": 0, "draws": 0, "pf": 0.0, "pa": 0.0} for rid in rosters}
    rid_of = {json.dumps(t, sort_keys=True): rid for rid, t in team.items()}
    def rid(t): return rid_of[json.dumps(t, sort_keys=True)]
    for w, gs in weeks.items():
        for g in gs:
            for me, mp, op in ((g["t1"], g["p1"], g["p2"]), (g["t2"], g["p2"], g["p1"])):
                r = rec[rid(me)]
                r["pf"] += mp; r["pa"] += op
                r["wins" if mp > op else "losses" if mp < op else "draws"] += 1
    order = sorted(rosters, key=lambda x: (-(rec[x]["wins"] + rec[x]["draws"] / 2), -rec[x]["pf"]))
    teams = []
    for i, x in enumerate(order, 1):
        r = rec[x]
        teams.append({"rank": i, "teamId": str(x), **team[x], "wins": r["wins"], "losses": r["losses"],
                      "draws": r["draws"], "pf": r2(r["pf"]), "pa": r2(r["pa"]), "regRank": i})
    L["seasons"][str(Y)] = {"year": Y, "inProgress": not season_done, "throughWeek": last_week,
                            "platform": "Sleeper", "teams": teams, "champion": None,
                            "runnerUp": None, "lastPlace": None, "weeks": weeks}

    # ---- rosters (current) --------------------------------------------
    L["rosters"][str(Y)] = {}
    for x, r in rosters.items():
        starters = [p for p in (r.get("starters") or []) if p and p != "0"]
        ir = r.get("reserve") or []
        row = lambda p, s: {"slot": s, "name": pname(p), "pos": ppos(p), "nflTeam": pteam(p), "pts": r2(player_pts.get(p))}
        L["rosters"][str(Y)][str(x)] = {
            "starters": [row(p, slots[i] if i < len(slots) else "FLEX") for i, p in enumerate(starters)],
            "bench": [row(p, "BN") for p in (r.get("players") or []) if p not in starters and p not in ir],
            "ir": [row(p, "IR") for p in ir]}

    # ---- draft --------------------------------------------------------
    picks = get(f"/draft/{league['draft_id']}/picks") if league.get("draft_id") else []
    L["draftBoards"][str(Y)] = [{
        "round": p["round"], "pick": p["pick_no"], "teamId": str(p["roster_id"]),
        "teamName": team[p["roster_id"]]["teamName"], "manager": team[p["roster_id"]]["manager"],
        "logo": team[p["roster_id"]]["logo"], "playerId": p["player_id"],
        "playerName": f"{p['metadata'].get('first_name', '')} {p['metadata'].get('last_name', '')}".strip(),
        "pos": p["metadata"].get("position")} for p in picks]

    # ---- trades -------------------------------------------------------
    trades = []
    for w in range(1, max(cur_week, last_week) + 1 if not season_done else 19):
        for t in get(f"/league/{league_id}/transactions/{w}"):
            if t["type"] != "trade" or t["status"] != "complete":
                continue
            legs = defaultdict(list)   # (from, to) -> items
            for pid, to in (t.get("adds") or {}).items():
                frm = (t.get("drops") or {}).get(pid)
                legs[(frm, to)].append({"type": "player", "name": pname(pid), "pos": ppos(pid)})
            for dp in t.get("draft_picks") or []:
                legs[(dp["previous_owner_id"], dp["owner_id"])].append(
                    {"type": "pick", "desc": f"{dp['season']} round {dp['round']} pick"})
            for wb in t.get("waiver_budget") or []:
                legs[(wb["sender"], wb["receiver"])].append({"type": "faab", "desc": f"${wb['amount']} FAAB"})
            ts = datetime.fromtimestamp(t["created"] / 1000, tz=timezone.utc)
            trades.append({"year": Y, "date": ts.strftime("%Y-%m-%dT%H:%M:%S"), "week": t.get("leg") or w,
                           "legs": [{"from": team[f], "to": team[to], "items": items}
                                    for (f, to), items in sorted(legs.items(), key=lambda kv: kv[0][1]) if f in team]})
    trades.sort(key=lambda t: t["date"])
    L["trades"].extend(trades)

    # ---- head-to-head -------------------------------------------------
    for w, gs in weeks.items():
        for g in gs:
            for me, mp, op, opp in ((g["t1"], g["p1"], g["p2"], g["t2"]), (g["t2"], g["p2"], g["p1"], g["t1"])):
                key = f"{me['userId']}|{opp['userId']}"
                d = L["h2h"].setdefault(key, {"w": 0, "l": 0, "pf": 0, "pa": 0, "games": []})
                d["games"].append({"year": Y, "week": int(w), "pf": mp, "pa": op,
                                   "result": "W" if mp > op else "L" if mp < op else "T", "kind": "reg"})
                recount_h2h(d)

    # ---- all-time leaderboard (W-L and points only; finishes wait for the final) ----
    for x in rosters:
        uid = team[x]["userId"]
        e = next(e for e in L["leaderboard"] if e["userId"] == uid)
        r = rec[x]
        e["_live"] = {"year": Y, "wins": r["wins"], "losses": r["losses"], "draws": r["draws"],
                      "pf": r2(r["pf"]), "pa": r2(r["pa"]), "prevLastTeam": e.get("lastTeam")}
        for f in ("wins", "losses", "draws"):
            e[f] += r[f]
        e["pf"] = r2(e["pf"] + r["pf"]); e["pa"] = r2(e["pa"] + r["pa"])
        e["seasons"] += 1
        e["yearsList"] = sorted(set(e["yearsList"]) | {Y})
        e["lastTeam"] = team[x]["teamName"]
        finish_lb(e)

    # ---- record book ------------------------------------------------------
    L.setdefault("_recordsBefore", {})[str(Y)] = json.loads(json.dumps(L["records"]))
    R = L["records"]
    tl = lambda t: {k: t[k] for k in ("teamName", "manager", "logo", "userId")}
    wk_rows, game_rows = [], []
    for w, gs in weeks.items():
        for g in gs:
            for me, mp, opp, op in ((g["t1"], g["p1"], g["t2"], g["p2"]), (g["t2"], g["p2"], g["t1"], g["p1"])):
                wk_rows.append({"pts": mp, "year": Y, "week": int(w), "kind": "reg", "team": tl(me),
                                "opp": tl(opp), "oppPts": op, "win": mp > op})
            if g["p1"] == g["p2"]:
                continue
            (wt, ws), (lt, ls) = sorted([(g["t1"], g["p1"]), (g["t2"], g["p2"])], key=lambda z: -z[1])
            game_rows.append({"margin": r2(ws - ls), "total": r2(ws + ls), "year": Y, "week": int(w), "kind": "reg",
                              "wScore": ws, "lScore": ls, "winnerT": tl(wt), "loserT": tl(lt)})
    def merge(key, rows, sort_key, n=None):
        n = n or len(R[key]) or 10
        R[key] = sorted(R[key] + rows, key=sort_key)[:n]
    merge("highestWeek", wk_rows, lambda r: -r["pts"])
    merge("lowestWeek", [r for r in wk_rows if r["pts"] > 0], lambda r: r["pts"])
    merge("mostInLoss", [r for r in wk_rows if not r["win"] and r["pts"] < r["oppPts"]], lambda r: -r["pts"])
    merge("fewestInWin", [r for r in wk_rows if r["win"]], lambda r: r["pts"])
    merge("blowouts", game_rows, lambda r: -r["margin"])
    merge("nailbiters", game_rows, lambda r: r["margin"])
    merge("highestScoring", game_rows, lambda r: -r["total"])
    merge("topPlayerGames", [{**g, "team": tl(g["team"])} for g in games_played], lambda r: -r["pts"])

    L["years"] = sorted(set(L["years"]) | {Y})
    save_data(L)
    leader = teams[0]
    print(f"Added {Y} through week {last_week}: {len(trades)} trades, {len(picks)} draft picks. "
          f"Leader: {leader['manager']} ({leader['wins']}-{leader['losses']}).")


if __name__ == "__main__":
    main()
