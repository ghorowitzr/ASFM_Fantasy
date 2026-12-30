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
    derived = L.get("_derivedBefore", {}).pop(str(Y), None)
    if derived:  # draft steals, worst trades and trade master as they were before this season
        L.update(derived)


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
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    through = next((int(a.split("=", 1)[1]) for a in sys.argv[1:] if a.startswith("--through=")), None)
    league_id = args[0] if args else DEFAULT_LEAGUE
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
    if through:                         # count a week as done before Sleeper rolls over (e.g. after Sunday night)
        last_week = min(reg_end, through)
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
                legs[(frm, to)].append({"type": "player", "name": pname(pid), "pos": ppos(pid), "id": pid})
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
    if last_week >= reg_end:            # regular season complete: the season-long records
        season_rows = [{"year": Y, "manager": t["manager"], "teamName": t["teamName"], "logo": t["logo"],
                        "wins": t["wins"], "losses": t["losses"], "pf": t["pf"], "pa": t["pa"],
                        "winPct": round(t["wins"] / max(1, t["wins"] + t["losses"] + t["draws"]), 4), "rank": None}
                       for t in teams]
        merge("bestSeasonPF", season_rows, lambda r: -r["pf"])
        merge("bestSeasonRec", season_rows, lambda r: (-r["winPct"], -r["wins"], -r["pf"]))

    # ---- draft steals, worst trades, trade master ------------------------
    update_derived(L, Y, league, team, rosters, players, picks, last_week)

    # ---- live championship odds -----------------------------------------
    L["liveOdds"] = None if season_done else live_odds(
        league, league_id, Y, rosters, team, players, weeks, last_week, slots, order, rec)

    L["years"] = sorted(set(L["years"]) | {Y})
    save_data(L)
    leader = teams[0]
    print(f"Added {Y} through week {last_week}: {len(trades)} trades, {len(picks)} draft picks. "
          f"Leader: {leader['manager']} ({leader['wins']}-{leader['losses']}).")


def update_derived(L, Y, league, team, rosters, players, picks, last_week):
    """Fold this season into the draft steals, the most lopsided trades and the trade master table."""
    import copy
    import math
    from zoneinfo import ZoneInfo
    L.setdefault("_derivedBefore", {})[str(Y)] = copy.deepcopy(
        {"steals": L["steals"], "mistakes": L["mistakes"], "tradeMaster": L["tradeMaster"]})
    season = get(f"/stats/nfl/regular/{Y}?season_type=regular")
    weekly = {w: get(f"/stats/nfl/regular/{Y}/{w}") for w in range(1, last_week + 1)}
    pts = lambda pid: (season.get(pid) or {}).get("pts_ppr") or 0.0

    # draft steals: season points against what that pick usually produces (fit to past drafts)
    hist = [(r["pick"], r["exp"]) for rows in L["steals"]["byYear"].values() for r in rows]
    n = len(hist)
    if picks and n > 2:
        xs = [math.log(p) for p, _ in hist]; ys = [e for _, e in hist]
        mx, my = sum(xs) / n, sum(ys) / n
        b = sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / sum((x - mx) ** 2 for x in xs)
        a = my - b * mx
        scale = min(1.0, last_week / 17)          # past seasons ran 17 weeks; this one is partial
        rows = []
        for p in picks:
            pid = p["player_id"]
            pp = round(pts(pid), 1)
            exp = round(max(0.0, (a + b * math.log(p["pick_no"])) * scale), 1)
            t = team.get(p["roster_id"], {})
            rows.append({"pick": p["pick_no"], "round": p["round"], "playerId": pid,
                         "playerName": f"{p['metadata'].get('first_name', '')} {p['metadata'].get('last_name', '')}".strip(),
                         "pos": p["metadata"].get("position"), "teamId": str(p["roster_id"]), "pts": pp,
                         "year": Y, "manager": t.get("manager"), "logo": t.get("logo"),
                         "exp": exp, "vode": round(pp - exp, 1)})
        for k, r in enumerate(sorted(rows, key=lambda r: -r["pts"]), 1):
            r["prodRank"] = k
        L["steals"]["byYear"][str(Y)] = sorted(rows, key=lambda r: -r["vode"])[:12]
        L["steals"]["allTime"] = sorted(L["steals"]["allTime"] + L["steals"]["byYear"][str(Y)],
                                        key=lambda r: -r["vode"])[:len(L["steals"]["allTime"]) or 30]

    # trades: each side's points from the players it received, rest of season
    pt = ZoneInfo("America/Los_Angeles")
    def after(pid, start):
        return round(sum((weekly[w].get(pid) or {}).get("pts_ppr") or 0 for w in weekly if w >= start), 1)
    tm = {r["name"]: dict(r) for r in L["tradeMaster"]}
    new_mistakes = []
    for t in [t for t in L["trades"] if t["year"] == Y]:
        when = datetime.strptime(t["date"], "%Y-%m-%dT%H:%M:%S").replace(tzinfo=timezone.utc).astimezone(pt)
        start = t["week"] if when.weekday() in (1, 2) else t["week"] + 1   # Tue/Wed trades count that week
        sides = defaultdict(lambda: {"players": [], "total": 0.0})
        for leg in t["legs"]:
            for it in leg["items"]:
                if it.get("type") != "player" or not it.get("id"):
                    continue
                v = after(it["id"], start)
                to, frm = leg["to"]["manager"], leg["from"]["manager"]
                sides[to]["players"].append({"name": it["name"], "pos": it["pos"], "pts": v})
                sides[to]["total"] += v
                sides[to]["uid"], sides[to]["logo"] = leg["to"]["userId"], leg["to"]["logo"]
                for name, key in ((to, "gain"), (frm, "loss")):
                    r = tm.setdefault(name, {"name": name, "gain": 0.0, "loss": 0.0, "net": 0.0, "perSeason": 0.0, "_n": 0})
                    r[key] = round(r[key] + v, 1)
        if len(sides) == 2:
            (an, A), (bn, B) = sorted(sides.items(), key=lambda kv: -kv[1]["total"])
            if A["total"] - B["total"] > 0:
                new_mistakes.append({"year": Y, "week": t["week"], "weeksLeft": max(0, 17 - t["week"]), "date": t["date"],
                                     "winner": {"uid": A.get("uid"), "manager": an, "logo": A.get("logo"), "players": A["players"], "total": round(A["total"], 1)},
                                     "loser": {"uid": B.get("uid"), "manager": bn, "logo": B.get("logo"), "players": B["players"], "total": round(B["total"], 1)},
                                     "diffTotal": round(A["total"] - B["total"], 1)})
    L["mistakes"] = sorted(L["mistakes"] + new_mistakes, key=lambda m: -m["diffTotal"])[:len(L["mistakes"]) or 15]
    active = {t["manager"] for t in team.values()}
    old = {r["name"]: r for r in L["_derivedBefore"][str(Y)]["tradeMaster"]}
    for name, r in tm.items():
        o = old.get(name)
        seasons = (round(o["net"] / o["perSeason"]) if o and o.get("perSeason") else (
            max(1, next((e["seasons"] for e in L["leaderboard"] if e["name"] == name), 1) - 1) if o else 0))
        seasons += 1 if name in active else 0
        r["net"] = round(r["gain"] - r["loss"], 1)
        r["perSeason"] = round(r["net"] / max(1, seasons), 1)
        r.pop("_n", None)
    L["tradeMaster"] = sorted(tm.values(), key=lambda r: -r["net"])


SIMS = 50000
OUT = {"IR", "Sus", "PUP", "NA"}        # out for the rest of the season
SHORT = {"Out": 0.0, "Doubtful": 0.3}    # game-status tags: only applied to the next week
# players known to be playing despite an injury tag (Sleeper id -> name, for reference)
PLAYING = {"9221": "Jahmyr Gibbs", "9487": "Parker Washington"}
# players known to be out for specific weeks (Sleeper id -> weeks); None = rest of season
NOT_PLAYING = {"11584": {15}}   # Bucky Irving (ankle), Week 15
LINEUP = ["QB", "RB", "RB", "WR", "WR", "TE", "FLEX", "K", "DEF"]
FLEX_OK = {"RB", "WR", "TE"}


# consolation bracket as the league runs it, by season and week (Sleeper's losers bracket is ignored then)
CONSOLATION_OVERRIDE = {2026: {16: [(1, 12), (10, 5)], 17: [(10, 12)]}}


def american(p):
    """Fair (no-vig) American moneyline for probability p."""
    if p <= 0:
        return None
    if p >= 1:
        return -100000
    return -round(100 * p / (1 - p)) if p >= 0.5 else round(100 * (1 - p) / p)


def live_odds(league, league_id, Y, rosters, team, players, weeks, last_week, slots, order, rec):
    """Monte Carlo of the rest of the season: remaining regular-season weeks, seeding, playoff bracket.

    Each player's expected score in a given week is 75% his 2026 points per game (games with
    30% or fewer offensive snaps left out) and 25% Sleeper's projection for that week (0 on a bye or when Out/IR). Each team plays its
    best legal lineup; its weekly score is drawn from a normal distribution around that
    lineup's expected total, with the spread measured from this season's actual scores.
    The same model is also run as of one week earlier, to show how the odds moved.
    """
    import numpy as np
    stats = get(f"/stats/nfl/regular/{Y}?season_type=regular")
    with urllib.request.urlopen(f"https://api.sleeper.app/schedule/nfl/regular/{Y}", timeout=60) as r:
        sched = json.load(r)
    s = league["settings"]
    po_start, n_po = s["playoff_week_start"], s.get("playoff_teams", 6)
    rounds = 3 if n_po > 4 else 2
    po_weeks = list(range(po_start, po_start + rounds))
    # playoff rounds already decided (winners by week), from Sleeper's bracket
    po_won, po_pts = {}, {}
    if last_week >= po_start - 1:
        br = get(f"/league/{league_id}/winners_bracket") or []
        for k, wk in enumerate(po_weeks):
            ms = [m for m in br if m.get("r") == k + 1 and not m.get("p")]
            if ms and all(m.get("w") for m in ms):
                po_won[wk] = [m["w"] for m in ms]
                po_pts[wk] = {str(m["roster_id"]): m.get("points") or 0 for m in get(f"/league/{league_id}/matchups/{wk}")}
            else:
                break
    n_done = len(po_won)
    nxt_w = last_week + 1 if last_week + 1 < po_start else po_start + n_done
    first = max(1, last_week)                       # earliest week either run simulates
    all_weeks = list(range(first, po_start)) + po_weeks
    playing = {w: {g["home"] for g in sched if g["week"] == w} | {g["away"] for g in sched if g["week"] == w}
               for w in all_weeks}
    proj = {w: get(f"/projections/nfl/regular/{Y}/{w}") for w in all_weeks}
    pairs = {}
    for w in range(first, po_start):
        by = defaultdict(list)
        for m in get(f"/league/{league_id}/matchups/{w}"):
            if m.get("matchup_id"):
                by[m["matchup_id"]].append(m["roster_id"])
        pairs[w] = [tuple(sorted(v)) for v in by.values() if len(v) == 2]

    def pname_(pid):
        p = players.get(pid, {})
        if p.get("position") == "DEF":
            return f"{p.get('first_name', '')} {p.get('last_name', '')}".strip()
        return p.get("full_name") or f"{p.get('first_name', '')} {p.get('last_name', '')}".strip()

    # weekly stats: used for points per game (skipping games a player barely played) and matchup strength
    week_stats = {w: get(f"/stats/nfl/regular/{Y}/{w}") for w in range(1, nxt_w)}

    def ppg(pid):
        """Points per game, leaving out games where he played 30% or fewer of his team's offensive snaps."""
        if players.get(pid, {}).get("position") not in ("QB", "RB", "WR", "TE"):
            st = stats.get(pid) or {}
            gp = st.get("gp") or 0
            return (st.get("pts_ppr") or 0) / gp if gp else 0.0, gp
        pts = gp = 0
        for S in week_stats.values():
            v = S.get(pid) or {}
            if not v.get("gp"):
                continue
            tm, sn = v.get("tm_off_snp") or 0, v.get("off_snp") or 0
            if tm and sn / tm <= 0.30:
                continue
            pts += v.get("pts_ppr") or 0; gp += 1
        return (pts / gp if gp else 0.0), gp

    def expect(pid, w):
        p = players.get(pid, {})
        nfl = p.get("team") or (pid if p.get("position") == "DEF" else None)
        if pid in NOT_PLAYING and (NOT_PLAYING[pid] is None or w in NOT_PLAYING[pid]):
            return 0.0
        forced = pid in PLAYING
        if not nfl or nfl not in playing[w] or (p.get("injury_status") in OUT and not forced):
            return 0.0
        avg, gp = ppg(pid)
        pr = (proj[w].get(pid) or {}).get("pts_ppr") or 0
        if forced:
            if pr <= 0:
                pr = avg                            # no projection because of the tag: use his own average
            return 0.75 * avg + 0.25 * pr
        if pr > 0:
            wt = 0.25 if gp >= 4 else 0.75         # 75% points per game; lean on the projection for small samples
            val = (1 - wt) * avg + wt * pr
        else:
            val = 0.6 * avg                         # active but unprojected: discounted
        # a stale Out/Doubtful tag (left over from last week) is ignored when Sleeper projects him to play
        stale = pr > 0 and p.get("injury_status") == "Out"
        return val * (SHORT.get(p.get("injury_status"), 1.0) if w == nxt_w and not stale else 1.0)

    def best_lineup(pids, w, want_ids=False):
        pool = sorted(((expect(p, w), players.get(p, {}).get("position"), p) for p in pids), reverse=True)
        used, total = set(), 0.0
        for slot in LINEUP:
            for v, pos, p in pool:
                if p in used or not (pos == slot or (slot == "FLEX" and pos in FLEX_OK)):
                    continue
                used.add(p); total += v; break
        return total if not want_ids else (total, used)

    rids = sorted(rosters)
    idx = {r: i for i, r in enumerate(rids)}
    T = len(rids)
    means = {w: np.array([best_lineup(rosters[r].get("players") or [], w) for r in rids]) for w in all_weeks}

    # the coming week: use the lineups managers have actually set in Sleeper (empty slots get the best bench option)
    set_starters, live_pts = {}, {}
    if nxt_w in all_weeks:
        for m in get(f"/league/{league_id}/matchups/{nxt_w}"):
            set_starters[m["roster_id"]] = m.get("starters") or []
            live_pts[m["roster_id"]] = m.get("players_points") or {}
    # NFL games of the coming week that have kicked off (their players' points are real, not projected)
    started = {t for g in sched if g["week"] == nxt_w and g.get("status") not in (None, "pre_game")
               for t in (g["home"], g["away"])}
    # kickoff times for the coming week (lets the page estimate how much of a live game is left)
    kickoffs = {}
    try:
        url = (f"https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard"
               f"?seasontype=2&week={nxt_w}&dates={Y}")
        with urllib.request.urlopen(url, timeout=60) as resp:
            for ev in json.load(resp).get("events", []):
                for c in ev["competitions"][0]["competitors"]:
                    ab = c["team"]["abbreviation"]
                    kickoffs[{"WSH": "WAS"}.get(ab, ab)] = ev["date"]
    except Exception as ex:
        print("  kickoff times unavailable:", ex)
    done_teams = {t for g in sched if g["week"] == nxt_w and g.get("status") == "complete"
                  for t in (g["home"], g["away"])}
    def game_frac(tm):
        ko = kickoffs.get(tm) if isinstance(kickoffs, dict) else None
        if not ko:
            return 0.5
        mins = (datetime.now(timezone.utc) - datetime.fromisoformat(ko.replace("Z", "+00:00"))).total_seconds() / 60
        return min(0.97, max(0.03, mins / 190))
    def played(pid):
        p = players.get(pid, {})
        return (p.get("team") or (pid if p.get("position") == "DEF" else None)) in started
    ok = lambda pid, slot: (players.get(pid, {}).get("position") == slot or
                            (slot == "FLEX" and players.get(pid, {}).get("position") in FLEX_OK))
    def set_lineup(r, w):
        st = set_starters.get(r) or []
        if not any(p and p != "0" for p in st):
            return None
        bench = [p for p in (rosters[r].get("players") or []) if p not in st]
        rows_ = []
        for k, slot in enumerate(LINEUP):
            pid = st[k] if k < len(st) else "0"
            if not pid or pid == "0":
                cands = sorted(((expect(p, w), p) for p in bench if ok(p, slot)), reverse=True)
                pid = cands[0][1] if cands else None
                if pid:
                    bench.remove(pid)
            if pid and played(pid):
                act = float(live_pts.get(r, {}).get(pid) or 0.0)
                p_ = players.get(pid, {})
                tm = p_.get("team") or (pid if p_.get("position") == "DEF" else None)
                if tm in done_teams or p_.get("position") == "DEF":
                    rows_.append((slot, pid, act))   # final, or a defense: its live score stands
                else:                                # in progress: points so far + unplayed share of the projection
                    rows_.append((slot, pid, act + expect(pid, w) * (1 - game_frac(tm))))
            else:
                rows_.append((slot, pid, expect(pid, w) if pid else 0.0))
        return rows_
    set_rows = {r: set_lineup(r, nxt_w) for r in rids} if nxt_w in all_weeks else {}
    for r, rows_ in set_rows.items():
        if rows_:
            means[nxt_w][idx[r]] = sum(v for _, _, v in rows_)

    # weekly spread: how far teams' actual scores wander from their own season average
    scores = defaultdict(list)
    for gs in weeks.values():
        for g in gs:
            for t, p in ((g["t1"], g["p1"]), (g["t2"], g["p2"])):
                scores[t["userId"]].append(p)
    resid = [x - np.mean(v) for v in scores.values() for x in v]
    sd = float(np.std(resid, ddof=1)) if len(resid) > 10 else 25.0
    # per-team spread by week; in a week already under way only the unplayed part can still swing
    SDW = {w: np.full(T, sd) for w in all_weeks}
    for r, rows_ in set_rows.items():
        if rows_:
            tot = sum(v for _, _, v in rows_) or 1.0
            left = sum(v for _, pid, v in rows_ if not (pid and played(pid)))
            SDW[nxt_w][idx[r]] = sd * (max(0.0, left) / tot) ** 0.5

    def record_through(wk):
        w_ = np.zeros(T); pf_ = np.zeros(T)
        for k, gs in weeks.items():
            if int(k) > wk:
                continue
            for g in gs:
                a, b = idx[int(g["matchupId"].split("-")[2])], idx[int(g["matchupId"].split("-")[3])]
                pf_[a] += g["p1"]; pf_[b] += g["p2"]
                w_[a] += 1 if g["p1"] > g["p2"] else 0.5 if g["p1"] == g["p2"] else 0
                w_[b] += 1 if g["p2"] > g["p1"] else 0.5 if g["p1"] == g["p2"] else 0
        return w_, pf_

    def simulate(through, M=None, N=SIMS, fixed=None):
        M = M or means
        fixed = n_done if fixed is None else fixed
        rng = np.random.default_rng(2026 + through)
        w0, pf0 = record_through(through)
        wins = np.tile(w0, (N, 1)); pf = np.tile(pf0, (N, 1))
        reg_win = {}
        for w in range(through + 1, po_start):
            sc = M[w] + SDW[w] * rng.standard_normal((N, T))
            pf += sc
            for a, b in pairs[w]:
                ia, ib = idx[a], idx[b]
                aw = sc[:, ia] > sc[:, ib]
                wins[:, ia] += aw; wins[:, ib] += ~aw
                reg_win[(w, a, b)] = float(aw.mean())
        rank_all = np.argsort(-(wins * 1e6 + pf), axis=1)
        seeds = rank_all[:, :n_po]
        made = np.zeros(T); semis = np.zeros(T); final = np.zeros(T); champ = np.zeros(T); seed_sum = np.zeros(T)
        for k in range(T):
            np.add.at(seed_sum, rank_all[:, k], k + 1)
        np.add.at(made, seeds.ravel(), 1)
        rows = np.arange(N)
        # ASFM bracket: (1v8 winner) meets (4v5 winner); (3v6 winner) meets (2v7 winner)
        bracket = [(0, 7), (3, 4), (2, 5), (1, 6)] if n_po == 8 else [(0, 3), (1, 2)]
        sc = M[po_weeks[0]] + SDW[po_weeks[0]] * rng.standard_normal((N, T))
        def play(a, b, k):
            if k < fixed:                       # round already played: the real winner advances
                won = np.array([idx[r] for r in po_won[po_weeks[k]]])
                return np.where(np.isin(a, won), a, b)
            return np.where(sc[rows, a] >= sc[rows, b], a, b)
        alive = [play(seeds[:, a], seeds[:, b], 0) for a, b in bracket]
        for k, wk in enumerate(po_weeks[1:], 1):
            for t in alive:
                np.add.at(semis if len(alive) == 4 else final, t, 1)
            sc = M[wk] + SDW[wk] * rng.standard_normal((N, T))
            alive = [play(alive[i], alive[i + 1], k) for i in range(0, len(alive), 2)]
        np.add.at(champ, alive[0], 1)
        return {"made": made / N, "semis": semis / N, "final": final / N, "champ": champ / N,
                "seed": seed_sum / N, "reg_win": reg_win}

    now_ = simulate(last_week)
    before = simulate(last_week, fixed=n_done - 1) if n_done else (simulate(last_week - 1) if last_week >= 1 else None)
    weeks_left = list(range(last_week + 1, po_start)) + po_weeks[n_done:]

    # ---- key player: how much title equity each team gets from its most important player ----
    KS = 20000
    # replacement level = the best free agents a manager could pick up off waivers
    owned = {p for r in rosters.values() for p in (r.get("players") or [])}
    fa_pool = []
    for pos in ("QB", "RB", "WR", "TE", "K", "DEF"):
        cands = [pid for pid, p in players.items() if p.get("position") == pos and pid not in owned
                 and (p.get("team") or pos == "DEF") and (stats.get(pid) or {}).get("gp")]
        cands.sort(key=lambda pid: -sum(expect(pid, w) for w in weeks_left))
        fa_pool += cands[:2]
    key = {}
    for r in rids:
        i = idx[r]
        if now_["champ"][i] <= 0:
            continue
        roster = rosters[r].get("players") or []
        # Both sides of the comparison get the same waiver wire, so a free agent who would also
        # upgrade some other weak spot (say, a better TE) doesn't get credited against this player.
        full = roster + fa_pool
        starters = set()
        for w in weeks_left:
            starters |= best_lineup(roster, w, True)[1]
        with_fa = {w: best_lineup(full, w) for w in all_weeks}
        drops = []
        for pid in starters:
            rest = [p for p in full if p != pid]
            loss = sum(with_fa[w] - best_lineup(rest, w) for w in weeks_left)
            drops.append((loss, pid, rest))
        M1 = {w: means[w].copy() for w in all_weeks}
        for w in all_weeks:
            M1[w][i] = with_fa[w]
        base_i = float(simulate(last_week, M1, KS)["champ"][i])
        best = None
        for loss, pid, rest in sorted(drops, key=lambda d: -d[0])[:3]:
            M2 = {w: means[w].copy() for w in all_weeks}
            for w in all_weeks:
                M2[w][i] = best_lineup(rest, w)
            gain = float(base_i - simulate(last_week, M2, KS)["champ"][i])
            if best is None or gain > best[0]:
                best = (gain, pid, loss)
        if best:
            gain, pid, loss = best
            key[r] = {"id": pid, "name": pname_(pid), "pos": players.get(pid, {}).get("position"),
                      "nflTeam": players.get(pid, {}).get("team"), "gain": round(gain, 4),
                      "ptsOverRepl": round(loss / max(1, len(weeks_left)), 1)}

    # ---- upcoming matchups: how soft each team's starters' NFL opponents are, by playoff week ----
    opp_of = {}
    for g in sched:
        opp_of[(g["week"], g["home"])] = g["away"]; opp_of[(g["week"], g["away"])] = g["home"]
    allowed = defaultdict(lambda: defaultdict(float)); gp_def = defaultdict(int)
    for w in range(1, nxt_w):
        st = week_stats[w]
        for t in {t for (wk, t) in opp_of if wk == w}:
            gp_def[t] += 1
        for pid, v in st.items():
            p = players.get(pid, {})
            pos, nfl = p.get("position"), p.get("team")
            if pos not in ("QB", "RB", "WR", "TE", "K", "DEF") or not nfl or not v.get("pts_ppr"):
                continue
            o = opp_of.get((w, nfl))
            if o:
                allowed[pos][o] += v["pts_ppr"]
    factor = {}
    for pos, d in allowed.items():
        per = {t: d[t] / gp_def[t] for t in d if gp_def[t]}
        avg = sum(per.values()) / len(per)
        factor[pos] = {t: v / avg for t, v in per.items()}
    sos = {}
    for r in rids:
        roster = rosters[r].get("players") or []
        row = []
        for w in po_weeks:
            ids = best_lineup(roster, w, True)[1]
            num = den = 0.0
            for pid in ids:
                p = players.get(pid, {})
                pos, nfl = p.get("position"), p.get("team") or (pid if p.get("position") == "DEF" else None)
                o = opp_of.get((w, nfl))
                v = expect(pid, w)
                if not o or v <= 0:
                    continue
                num += v * factor.get(pos, {}).get(o, 1.0); den += v
            row.append({"week": w, "ease": round((num / den - 1) * 100, 1) if den else 0.0})
        sos[r] = row

    # ---- next-week lineup, slot by slot, for the matchup breakdowns ----
    ha = {}
    for g in sched:
        ha[(g["week"], g["home"])] = "vs"; ha[(g["week"], g["away"])] = "@"
    rank_pos = {pos: {t: k + 1 for k, t in enumerate(sorted(f, key=lambda t: -f[t]))} for pos, f in factor.items()}
    nxt = weeks_left[0]
    lineups = {}
    for r in rids:
        if set_rows.get(r) and nxt == nxt_w:
            chosen = set_rows[r]
        else:
            pool = sorted(((expect(p, nxt), players.get(p, {}).get("position"), p) for p in (rosters[r].get("players") or [])), reverse=True)
            used, chosen = set(), []
            for slot in LINEUP:
                for v, pos, pid in pool:
                    if pid in used or not ok(pid, slot):
                        continue
                    used.add(pid); chosen.append((slot, pid, v)); break
        rows_ = []
        for slot, pid, v in chosen:
            if not pid:
                continue
            if True:
                pos = players.get(pid, {}).get("position")
                pl = players.get(pid, {})
                nfl = pl.get("team") or (pid if pos == "DEF" else None)
                o = opp_of.get((nxt, nfl))
                rows_.append({"slot": slot, "id": pid, "name": pname_(pid), "pos": pos, "nfl": nfl,
                              "opp": o, "ha": ha.get((nxt, nfl), ""), "oppRank": rank_pos.get(pos, {}).get(o),
                              "exp": round(v, 1), "inj": None if pid in PLAYING else pl.get("injury_status"),
                              "ppg": round(ppg(pid)[0], 1), "done": bool(nxt == nxt_w and played(pid)),
                              "pre": round(expect(pid, nxt), 2)})
        # RB1/RB2 and WR1/WR2: order each position's starters by points per game
        for slot in ("RB", "WR"):
            spots = [k for k, x in enumerate(rows_) if x["slot"] == slot]
            ranked = sorted((rows_[k] for k in spots), key=lambda x: -x["ppg"])
            for k, x in zip(spots, ranked):
                rows_[k] = x
        lineups[r] = rows_

    out = []
    for r in rids:
        i = idx[r]
        pc = float(now_["champ"][i])
        out.append({**team[r], "teamId": str(r), "wins": rec[r]["wins"], "losses": rec[r]["losses"],
                    "draws": rec[r]["draws"], "pf": r2(rec[r]["pf"]), "seedNow": order.index(r) + 1,
                    "avgSeed": round(float(now_["seed"][i]), 2),
                    "proj": {str(w): round(float(means[w][i]), 1) for w in weeks_left},
                    "pPlayoffs": round(float(now_["made"][i]), 4), "pSemis": round(float(now_["semis"][i]), 4),
                    "pFinal": round(float(now_["final"][i]), 4), "pChamp": round(pc, 4),
                    "prevChamp": round(float(before["champ"][i]), 4) if before else None,
                    "prevPlayoffs": round(float(before["made"][i]), 4) if before else None,
                    "american": american(pc), "decimal": round(1 / pc, 2) if pc > 0 else None,
                    "keyPlayer": key.get(r), "matchups": sos.get(r), "lineup": lineups.get(r),
                    "sdNext": round(float(SDW[weeks_left[0]][i]), 2)})
    out.sort(key=lambda t: (-t["pChamp"], -t["pPlayoffs"], t["seedNow"]))
    games = [{"week": w, "t1": {**team[a], "teamId": str(a)}, "t2": {**team[b], "teamId": str(b)},
              "p1": round(p, 4), "p2": round(1 - p, 4), "ml1": american(p), "ml2": american(1 - p),
              "proj1": round(float(means[w][idx[a]]), 1), "proj2": round(float(means[w][idx[b]]), 1)}
             for (w, a, b), p in sorted(now_["reg_win"].items())]
    # consolation (toilet bowl) games still to be played this round
    consolation = []
    ovr = CONSOLATION_OVERRIDE.get(Y, {}).get(nxt_w)
    if ovr:
        # the league redid the consolation bracket by hand: Week 15 doesn't count, the same pairs replay
        # in Week 16, and the two losers meet in Week 17 for last place (The Odyssey)
        consolation = [{"t1": str(a_), "t2": str(b_), "week": nxt_w, "odysseyWeek": po_start + rounds - 1}
                       for a_, b_ in ovr]
    try:
        if ovr:
            raise StopIteration
        lb = get(f"/league/{league_id}/losers_bracket") or []
        open_ = [m for m in lb if not m.get("w") and m.get("t1") and m.get("t2")]
        if open_:
            r0 = min(m["r"] for m in open_)
            consolation = [{"t1": str(m["t1"]), "t2": str(m["t2"]), "p": m.get("p"), "week": po_start + r0 - 1}
                           for m in sorted(open_, key=lambda m: (m.get("p") or 0, m["m"])) if m["r"] == r0]
    except StopIteration:
        pass
    except Exception as ex:
        print("  consolation bracket unavailable:", ex)
    stamp = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    print(f"Live odds: {SIMS:,} sims, weekly SD {sd:.1f}. Favorite: {out[0]['manager']} {out[0]['pChamp']:.1%}")
    return {"year": Y, "leagueId": league_id, "generated": stamp, "sims": SIMS, "throughWeek": last_week, "weeklySD": round(sd, 1),
            "weeksLeft": weeks_left, "playoffWeekStart": po_start, "playoffTeams": n_po, "lineupWeek": weeks_left[0],
            "teams": out, "games": games, "kickoffs": kickoffs,
            "playoffResults": {str(w): [str(r) for r in v] for w, v in po_won.items()},
            "playoffScores": {str(w): v for w, v in po_pts.items()},
            "consolation": consolation}


if __name__ == "__main__":
    main()
