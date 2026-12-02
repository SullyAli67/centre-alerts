"""
Command Centre module: adhan (the call to prayer, on the mosque's own times).

Send this file to the bot in Telegram, then send /confirm.

What it adds
  - The adhan plays on the kitchen speaker at each prayer's time, using the
    timetable of UKIM Sparkbrook Islamic Centre. The bot reads it from the
    mosque's own website every few hours (the monthly timetable page and
    today's times on the home page) and keeps a copy, so it carries on if the
    website or the internet is down for a while. If the website does not
    answer, it tries again every half an hour, not every few seconds.
  - Fajr has its own adhan if you save one (with "as-salatu khayrun min
    an-nawm"), and can be played more quietly.
  - Whatever the kitchen speaker is playing (the night sound, a recitation,
    a link, a voice message) pauses for the adhan and then carries on from
    the same place. Nothing else starts while the adhan is playing.
  - /adhan shows today's times. /adhan off and /adhan on switch it all,
    /adhan fajr off (or dhuhr, asr, maghrib, isha) switches one prayer,
    /adhan skip silences the rest of today, /adhan test plays it now.
  - The morning recitation's "an hour after Fajr" follows the mosque's Fajr.
  - If a quieter recitation is playing (see /playat volume), the adhan plays
    at the speaker's usual volume, then the recitation carries on quietly.

Changed November 2026: the mosque's website stopped offering its timetable
as data (the address the bot used now answers "404 Not Found"), so the bot
now reads the same times from the web pages that people see.

Never without times (November 2026): the website is often down ("502 Bad
Gateway"), so the website is now only a top-up:
  - Every day the bot reads is kept for over a year, so by next year it has
    the mosque's whole calendar, even if the website disappears.
  - The mosque's November 2026 timetable is built in, so it starts matched.
  - For a day it has not read, the phone works the times out from the sun
    (no internet needed) and then shifts them by the mosque's own margins,
    learned from the nearest days it has read (the same date last year, once
    it has a year). /adhan says which kind of times it is using.
  - Failed reads are retried once straight away, then every half an hour,
    and the log only notes when the website goes down or comes back.

The whole year (November 2026): the mosque's timetable page has a month and
year chooser, so the bot now works that chooser itself and collects every
month of the year (and next year's, once the mosque publishes it), then
checks again every month in case the mosque revises a time. /adhan year does
it now and reports which months it has. With the year saved, the website
can be down for months and the adhan stays on the mosque's own times.

Save the recordings first: send the bot an adhan link, tap
"Save as looping sound" and reply "adhan all". For Fajr, the same with
"adhanfajr all".
"""
import calendar
import html
import json
import math
import os
import re
import shutil
import subprocess
import threading
import time
import urllib.parse
import urllib.request
from pathlib import Path

APP = Path.home() / ".centre"
STATE = APP / "adhan.json"
SITE = "https://www.sparkbrookmasjid.co.uk/"
MONTH_PAGE = SITE + "timetable/"                          # the whole month, as a table
RETRY = 1800                                              # after a failed read, wait this long
MOSQUE = "UKIM Sparkbrook"
TICK = float(os.environ.get("CENTRE_ADHAN_TICK", "10"))     # seconds between checks
REFRESH = 6 * 3600                                          # read the website this often
LATE = 5                                                    # still play up to 5 minutes late
PRAYERS = ["fajr", "dhuhr", "asr", "maghrib", "isha"]
NAMES = {"fajr": "Fajr", "dhuhr": "Dhuhr", "asr": "Asr", "maghrib": "Maghrib", "isha": "Isha"}
# Where each prayer's times are in the mosque's data: (begins, jamaat).
FIELDS = {"fajr": ("fajr_begins", "fajr_jamah"), "dhuhr": ("zuhr_begins", "zuhr_jamah"),
          "asr": ("asr_mithl_2", "asr_jamah"), "maghrib": ("maghrib_begins", "maghrib_jamah"),
          "isha": ("isha_begins", "isha_jamah")}
DEFAULTS = {"on": True, "prayers": {p: True for p in PRAYERS}, "asr": 2, "fajr_volume": None,
            "sound": "adhan", "fajr_sound": "adhanfajr", "skip": None, "done": {}, "days": {},
            "fetched": 0, "year_fetched": 0, "months": []}
YEARLY = 30 * 86400                                       # collect the whole year this often
GAP = float(os.environ.get("CENTRE_ADHAN_GAP", "6"))      # seconds between months, to be polite
KEEP_DAYS = 400                                           # a year of the mosque's days, and a bit
PLACE = (52.4723, -1.8640)                                # the mosque, Sparkbrook (latitude, longitude)
# The mosque's own timetable for November 2026, from its website, built in so
# the bot is matched to the mosque from the start. Day: Fajr, sunrise, Zuhr,
# Asr, Maghrib, Isha (as printed, without am or pm), then the jamaat times on
# the days they change (Fajr, Zuhr, Asr, Isha).
BUILT_IN = ("2026-11", """
1 5.23 7.03 11.56 2.48 4.38 6.00 6.00 1.00 3.15 7.15
2 5.25 7.05 11.56 2.46 4.36 5.59
3 5.27 7.07 11.56 2.44 4.34 5.57
4 5.29 7.09 11.56 2.43 4.32 5.56
5 5.31 7.11 11.56 2.41 4.30 5.55
6 5.33 7.13 11.56 2.39 4.29 5.53
7 5.34 7.14 11.56 2.38 4.27 5.51 6.15 1.00 3.00 7.15
8 5.36 7.16 11.56 2.36 4.25 5.49
9 5.38 7.18 11.56 2.35 4.24 5.47
10 5.40 7.20 11.56 2.33 4.22 5.46
11 5.42 7.22 11.56 2.32 4.20 5.45
12 5.43 7.23 11.56 2.30 4.19 5.43
13 5.45 7.25 11.57 2.29 4.17 5.41
14 5.47 7.27 11.57 2.28 4.16 5.40 6.30 1.00 2.45 7.15
15 5.49 7.29 11.57 2.26 4.14 5.39
16 5.51 7.31 11.57 2.25 4.13 5.37
17 5.52 7.32 11.57 2.24 4.12 5.36
18 5.54 7.34 11.57 2.22 4.10 5.34
19 5.56 7.36 11.58 2.21 4.09 5.33
20 5.58 7.38 11.58 2.20 4.08 5.32
21 5.59 7.39 11.58 2.19 4.06 5.31 6.30 1.00 2.45 7.15
22 6.01 7.41 11.59 2.18 4.05 5.30
23 6.03 7.43 11.59 2.17 4.04 5.29
24 6.04 7.44 11.59 2.16 4.03 5.27
25 6.06 7.46 11.59 2.15 4.02 5.26
26 6.08 7.48 12.00 2.14 4.01 5.25
27 6.09 7.49 12.00 2.13 4.00 5.25
28 6.11 7.51 12.00 2.13 3.59 5.24 6.45 1.00 2.45 7.15
29 6.12 7.52 12.00 2.12 3.59 5.23
30 6.14 7.54 12.00 2.11 3.58 5.22
""")
MONTHS = {name.lower(): n for n, name in enumerate(calendar.month_name) if name}
# The monthly table's columns, in order, and where each goes. The jamaat
# columns are left blank on days when the jamaat time has not changed.
COLUMNS = ["day", "hijri", "weekday", "fajr", "fajr_j", "sunrise", "dhuhr", "dhuhr_j",
           "asr", "asr_j", "maghrib", "isha", "isha_j"]


def log(*parts):
    print(time.strftime("%d %b %H:%M:%S"), "adhan:", *parts, flush=True)


def run(cmd, timeout=60):
    try:
        done = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout,
                              stdin=subprocess.DEVNULL)
        return done.returncode == 0, done.stdout, done.stderr
    except FileNotFoundError:
        return False, "", f"{cmd[0]} is not installed"
    except subprocess.TimeoutExpired:
        return False, "", "it took too long"


def minutes_of(text):
    """'05:27:00' -> 327. Returns None if it is not a real time."""
    try:
        hours, mins = (int(part) for part in str(text).split(":")[:2])
    except ValueError:
        return None
    if not (0 <= hours <= 23 and 0 <= mins <= 59) or (hours, mins) == (0, 0):
        return None
    return hours * 60 + mins


def clock_text(value):
    return "%02d:%02d" % divmod(int(value) % 1440, 60)


def clock_24(text, column):
    """'5.42', '1.00' or '7:15 pm' -> minutes after midnight. The monthly table
    has no am or pm, so the column decides: Fajr and sunrise are morning,
    Zuhr is late morning or afternoon, Asr, Maghrib and Isha are afternoon or
    evening."""
    found = re.search(r"(\d{1,2})[.:](\d{2})\s*([ap]\.?m)?", str(text or ""), re.I)
    if not found:
        return None
    hours, mins, half = int(found[1]), int(found[2]), (found[3] or "").lower()[:1]
    if not (1 <= hours <= 23 and 0 <= mins <= 59) and hours != 0:
        return None
    if half == "p" and hours < 12:
        hours += 12
    elif half == "a" and hours == 12:
        hours = 0
    elif not half:
        prayer = column.split("_")[0]
        if prayer == "dhuhr" and hours < 10:
            hours += 12                       # 1.00 is one in the afternoon
        elif prayer in ("asr", "maghrib", "isha") and hours < 12:
            hours += 12
    if hours == 24 or (hours, mins) == (0, 0):
        return None
    return hours * 60 + mins


def built_in_days():
    """The built-in timetable as {'2026-11-01': times, ...}."""
    month, table = BUILT_IN
    days, carried = {}, {}
    for line in table.split("\n"):
        cells = line.split()
        if len(cells) < 7:
            continue
        begins = dict(zip(["fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha"], cells[1:7]))
        begins = {k: clock_24(v, k) for k, v in begins.items()}
        if len(cells) >= 11:
            carried = {k: clock_24(v, k) for k, v in zip(["fajr", "dhuhr", "asr", "isha"], cells[7:11])}
        times = {p: [begins[p], carried.get(p, begins[p])] for p in PRAYERS}
        times["asr1"], times["sunrise"] = None, begins["sunrise"]
        days[f"{month}-{int(cells[0]):02d}"] = times
    return days


def worked_out(day):
    """Prayer times for a date ('2026-11-11') worked out on the phone from the
    sun's position, with no internet: Fajr when the sun is 15 degrees below the
    horizon, Zuhr at midday, Asr when a shadow is twice an object's height plus
    its midday shadow (the Hanafi time), Maghrib at sunset, Isha at 13 degrees.
    In a British summer the sun never sinks that far, so Fajr and Isha then use
    a seventh of the night, the usual rule for northern places. These are only
    the starting point: the mosque's own margins are added afterwards.
    Returns {name: minutes after midnight, local clock}."""
    year, month, date = (int(x) for x in day.split("-"))
    lat, lon = math.radians(PLACE[0]), PLACE[1]
    # The sun's position at midday, from the standard almanac formulas.
    days = calendar.timegm((year, month, date, 12, 0, 0)) / 86400 + 2440587.5 - 2451545.0
    anomaly = math.radians((357.529 + 0.98560028 * days) % 360)
    mean = (280.459 + 0.98564736 * days) % 360
    along = math.radians((mean + 1.915 * math.sin(anomaly) + 0.020 * math.sin(2 * anomaly)) % 360)
    tilt = math.radians(23.439 - 0.00000036 * days)
    ascension = math.degrees(math.atan2(math.cos(tilt) * math.sin(along), math.cos(along))) / 15
    declination = math.asin(math.sin(tilt) * math.sin(along))
    lag = ((mean / 15 - ascension % 24) + 12) % 24 - 12          # the "equation of time"
    noon = 12 - lag - lon / 15                                    # hours, UTC

    def hours_from_noon(altitude):
        """How long before or after midday the sun stands at this height (degrees)."""
        cos_h = ((math.sin(math.radians(altitude)) - math.sin(lat) * math.sin(declination))
                 / (math.cos(lat) * math.cos(declination)))
        return None if abs(cos_h) > 1 else math.degrees(math.acos(cos_h)) / 15

    rise_set = hours_from_noon(-0.833)
    night = 24 - 2 * rise_set
    fajr, isha = hours_from_noon(-15), hours_from_noon(-13)
    shadow = math.degrees(math.atan(1 / (2 + math.tan(abs(lat - declination)))))
    utc = {"fajr": noon - (fajr if fajr and fajr < rise_set + night / 7 else rise_set + night / 7),
           "sunrise": noon - rise_set, "dhuhr": noon, "asr": noon + hours_from_noon(shadow),
           "maghrib": noon + rise_set,
           "isha": noon + (isha if isha and isha < rise_set + night / 7 else rise_set + night / 7)}
    # Some mosques instead set Fajr a fixed time before sunrise, and Isha a fixed
    # time after sunset. Sparkbrook's Fajr does (an hour and forty minutes in
    # November). These give the bot that rule to measure against too.
    utc["fajr_gap"], utc["isha_gap"] = utc["sunrise"], utc["maghrib"]
    shift = time.localtime(calendar.timegm((year, month, date, 12, 0, 0))).tm_gmtoff / 3600
    return {name: (value + shift) * 60 for name, value in utc.items()}


def apart(first, second):
    """Days between two dates' places in the year, either way round (so
    30 December and 2 January are 3 apart, and a date matches last year's)."""
    a = time.strptime(first, "%Y-%m-%d").tm_yday
    b = time.strptime(second, "%Y-%m-%d").tm_yday
    return min(abs(a - b), 365 - abs(a - b))


def attribute(tag, name):
    """The value of one attribute inside an HTML tag, or None."""
    found = re.search(rf"""\b{name}\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))""", tag, re.I)
    return html.unescape(next(g for g in found.groups() if g is not None)) if found else None


def month_number(text):
    """'November', 'nov', '11' -> 11; anything else -> None."""
    text = str(text or "").strip().lower()
    if text.isdigit():
        return int(text) if 1 <= int(text) <= 12 else None
    for name, number in MONTHS.items():
        if len(text) >= 3 and name.startswith(text):
            return number
    return None


def find_chooser(page, address):
    """Find the month-and-year chooser on the timetable page and describe how
    to work it: where it sends, how (in the address or as a posted form), the
    name of the month box and the value for each month, the year box and the
    years on offer, and any hidden fields the website expects back.
    Returns None if the page has no month chooser."""
    forms = [(tag, body) for tag, body in re.findall(r"<form\b([^>]*)>(.*?)</form>", page, re.I | re.S)]
    forms.append(("", page))              # a chooser that is not inside a form at all
    for tag, body in forms:
        chooser = {"post": (attribute(tag, "method") or "get").lower() == "post",
                   "to": urllib.parse.urljoin(address, attribute(tag, "action") or ""),
                   "extra": {}, "month": None, "months": {}, "year": None, "years": {}}
        for box, inside in re.findall(r"<select\b([^>]*)>(.*?)</select>", body, re.I | re.S):
            name = attribute(box, "name") or attribute(box, "id")
            options = [(attribute(o, "value"), " ".join(html.unescape(t).split()))
                       for o, t in re.findall(r"<option\b([^>]*)>([^<]*)", inside, re.I)]
            options = [(text if value is None else value, text) for value, text in options]
            # The month's own name is the surest guide; its value may be a number or a name.
            months = {month_number(text) or month_number(value): value for value, text in options
                      if not text.isdigit() or len(options) == 12}
            months.pop(None, None)
            years = {int(text): value for value, text in options if re.fullmatch(r"20\d\d", text)}
            if name and len(months) == 12 and not chooser["month"]:
                chooser["month"], chooser["months"] = name, months
            elif name and years and not chooser["year"]:
                chooser["year"], chooser["years"] = name, years
            elif name:                    # some other box: send back what was selected
                chosen = [v for o, v in zip(re.findall(r"<option\b([^>]*)>", inside, re.I), options)
                          if re.search(r"\bselected\b", o, re.I)]
                if chosen:
                    chooser["extra"][name] = chosen[0][0]
        if not chooser["month"]:
            continue
        for field in re.findall(r"<input\b([^>]*)>", body, re.I):
            name, kind = attribute(field, "name"), (attribute(field, "type") or "text").lower()
            if not name:
                continue
            if kind == "hidden" or (kind == "submit" and tag):
                chooser["extra"][name] = attribute(field, "value") or ""
            elif "year" in name.lower() and not chooser["year"]:
                chooser["year"] = name    # a box you type the year into
        for field in re.findall(r"<button\b([^>]*)>", body, re.I) if tag else []:
            if attribute(field, "name"):
                chooser["extra"][attribute(field, "name")] = attribute(field, "value") or ""
        return chooser
    return None


def page_outline(page):
    """The chooser parts of a page, one per line, for the log when the bot
    cannot work the chooser out (so the code can be taught the new layout)."""
    parts = re.findall(r"<(?:form|select|input|button)\b[^>]*>|<option\b[^>]*>[^<]{0,20}", page, re.I)
    return " ".join(" ".join(part.split()) for part in parts)[:1500]


def page_rows(page):
    """Every table row of a web page as a list of plain-text cells."""
    rows = []
    for row in re.findall(r"<tr\b.*?</tr>", page, re.I | re.S):
        cells = re.findall(r"<t[dh]\b[^>]*>(.*?)</t[dh]>", row, re.I | re.S)
        rows.append([" ".join(html.unescape(re.sub(r"<[^>]+>", " ", c)).split()) for c in cells])
    return rows


def plain_text(page):
    page = re.sub(r"<(script|style)\b.*?</\1>", " ", page, flags=re.I | re.S)
    return " ".join(html.unescape(re.sub(r"<[^>]+>", " ", page)).split())


def read_month(page, today=None):
    """The /timetable/ page -> {'2026-11-11': times, ...}."""
    today = today or time.localtime()
    text = plain_text(page)
    found = re.search(r"TIME\s*TABLE\s+([A-Za-z]+)\s+(\d{4})", text, re.I)
    month = MONTHS.get(found[1].lower()) if found else None
    year = int(found[2]) if found else today.tm_year
    month = month or today.tm_mon
    days, carried = {}, {}
    for cells in page_rows(page):
        if len(cells) < len(COLUMNS) or not cells[0].isdigit():
            continue
        day = int(cells[0])
        if not 1 <= day <= calendar.monthrange(year, month)[1]:
            continue
        values = {}
        for column, cell in zip(COLUMNS[3:], cells[3:]):
            value = clock_24(cell, column)
            if value is None and column.endswith("_j"):
                value = carried.get(column)       # blank: the same as the day before
            values[column] = value
            if column.endswith("_j") and value is not None:
                carried[column] = value
        order = [values[c] for c in ("fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha")]
        if None in order or order != sorted(order):
            log(f"skipped day {day} of the month: the times did not make sense", cells)
            continue
        weekday = cells[2][:3].lower()
        actual = calendar.day_abbr[calendar.weekday(year, month, day)].lower()
        if weekday.isalpha() and weekday != actual:
            log(f"the timetable says day {day} is a {cells[2]}, but it is a {actual}; "
                "is it the month I think it is?")
            return {}
        days[f"{year:04d}-{month:02d}-{day:02d}"] = {
            "fajr": [values["fajr"], values["fajr_j"]],
            "dhuhr": [values["dhuhr"], values["dhuhr_j"]],
            "asr": [values["asr"], values["asr_j"]],
            "maghrib": [values["maghrib"], values["maghrib"]],
            "isha": [values["isha"], values["isha_j"]],
            "asr1": None, "sunrise": values["sunrise"]}
    return days


def read_today(page):
    """The home page's 'Prayer Times' box -> {'2026-11-11': times}, or {}."""
    text = plain_text(page)
    when = re.search(r"([A-Z][a-z]+)\s+(\d{1,2}),\s+(\d{4})\s+Next\b", text)
    if not when or when[1].lower() not in MONTHS:
        return {}
    day = f"{int(when[3]):04d}-{MONTHS[when[1].lower()]:02d}-{int(when[2]):02d}"
    clock = r"(\d{1,2}[:.]\d{2}\s*[ap]\.?m)"
    got = {}
    for name, key in (("Fajr", "fajr"), ("Sunrise", "sunrise"), ("Zuhr", "dhuhr"),
                      ("Dhuhr", "dhuhr"), ("Asr", "asr"), ("Maghrib", "maghrib"),
                      ("Isha", "isha")):
        found = re.search(rf"\b{name}\s+{clock}(?:\s+{clock})?", text, re.I)
        if found and key not in got:
            got[key] = [clock_24(found[1], key), clock_24(found[2], key) if found[2] else None]
    if not all(k in got for k in PRAYERS):
        return {}
    times = {p: got[p] for p in PRAYERS}
    times["asr1"], times["sunrise"] = None, (got.get("sunrise") or [None])[0]
    return {day: times}


class Adhan:
    def __init__(self, bot):
        self.bot = bot
        self.lock = threading.RLock()
        self.warned = {}
        self.tried = 0                    # when the website was last asked, even if it failed
        self.down_since = None            # when the website stopped answering, for the log
        self.margins = {}                 # learned mosque-minus-sun differences, by date
        self.collecting = threading.Lock()   # one whole-year collection at a time
        self.year_tried = 0
        try:
            self.state = json.loads(STATE.read_text())
        except (OSError, ValueError):
            self.state = {}
        for key, value in DEFAULTS.items():
            self.state.setdefault(key, json.loads(json.dumps(value)))
        for prayer in PRAYERS:
            self.state["prayers"].setdefault(prayer, True)
        for day, times in built_in_days().items():
            self.state["days"].setdefault(day, times)
        bot.adhan = self
        self.add_commands()
        threading.Thread(target=self.keeper, daemon=True).start()

    def save(self):
        with self.lock:
            STATE.write_text(json.dumps(self.state, indent=2))

    def tell_once(self, name, text, every=12 * 3600):
        if time.time() - self.warned.get(name, 0) >= every:
            self.warned[name] = time.time()
            self.bot.tell_owner(text)

    # ------------------------------------------------------------ the timetable

    def download(self, address, form=None):
        """One page from the mosque's website, as text. Tries twice, as its
        server often fails once and then answers. Returns (page, None) or
        (None, what went wrong)."""
        failure = ""
        for attempt in (1, 2):
            try:
                # Asked exactly like /phone fetch, which the website accepts. Since
                # 30 Nov 2026 it refused the older browser name and the Referer line.
                request = urllib.request.Request(
                    address, data=urllib.parse.urlencode(form).encode() if form else None,
                    headers={"User-Agent": "Mozilla/5.0 (Linux; Android 15; SM-F966B) "
                                           "AppleWebKit/537.36 (KHTML, like Gecko) "
                                           "Chrome/131.0.0.0 Mobile Safari/537.36",
                             "Accept": "text/html,application/xhtml+xml,application/xml;"
                                       "q=0.9,*/*;q=0.8",
                             "Accept-Language": "en-GB,en;q=0.9"})
                with urllib.request.urlopen(request, timeout=30) as reply:
                    return reply.read().decode("utf-8", "replace"), None
            except Exception as problem:
                failure = repr(problem)[:200]
                if attempt == 1:
                    time.sleep(20)
        return None, failure

    def store(self, found):
        """Keep the days read from the website. Returns how many."""
        stored = 0
        with self.lock:
            for day, times in found.items():
                if times["fajr"][0] and times["isha"][0]:
                    old = self.state["days"].get(day) or {}
                    if times.get("asr1") is None and old.get("asr1"):
                        times["asr1"] = old["asr1"]
                    self.state["days"][day] = times
                    stored += 1
            if stored:
                self.margins = {}                 # learn the margins again from the new days
                keep = time.strftime("%Y-%m-%d", time.localtime(time.time() - KEEP_DAYS * 86400))
                self.state["days"] = {d: t for d, t in self.state["days"].items() if d >= keep}
                self.state["months"] = sorted({d[:7] for d, t in self.state["days"].items()
                                               if sum(1 for e in self.state["days"]
                                                      if e[:7] == d[:7]) >= 28})
                self.save()
        return stored

    def fetch(self):
        """Read this month from the mosque's timetable page, and today from its
        home page (which wins if they differ, as the mosque updates it first).
        Returns how many days were stored, or 0 if the website did not answer."""
        self.tried = time.time()
        found = {}
        for which, address, reader in (("month", MONTH_PAGE, read_month),
                                       ("today", SITE, read_today)):
            page, failure = self.download(address)
            if page is None:
                if self.down_since is None:
                    log(f"could not read the mosque's {which} timetable: {failure}. Using the "
                        "times I have; I will keep trying every half an hour quietly.")
                continue
            try:
                days = reader(page)
            except Exception as problem:
                days = {}
                log(f"could not make sense of the mosque's {which} page:", repr(problem)[:200])
            if not days:
                hint = (" (the website showed a security check instead of the page)"
                        if "captcha" in page.lower() else "")
                log(f"the mosque's {which} page had no prayer times I could read{hint}")
            found.update(days)
        if not found and self.down_since is None:
            self.down_since = time.time()
        stored = self.store(found)
        if stored:
            if self.down_since is not None:
                log(f"the mosque's website is answering again after "
                    f"{(time.time() - self.down_since) / 3600:.1f} hours")
                self.down_since = None
            with self.lock:
                self.state["fetched"] = time.time()
                self.save()
            log(f"read {stored} days from the mosque's website")
        return stored

    def collect_year(self, only_missing=False):
        """Work the timetable page's month-and-year chooser to read every month
        the mosque has published: this year, and next year once it is offered.
        With only_missing, months already saved in full are not asked for again.
        Returns (months read, like ['2026-01', ...], and a note if it went wrong)."""
        if not self.collecting.acquire(blocking=False):
            return [], "I am already collecting the year."
        try:
            self.year_tried = time.time()
            page, failure = self.download(MONTH_PAGE)
            if page is None:
                return [], f"The website did not answer ({failure})."
            chooser = find_chooser(page, MONTH_PAGE)
            if not chooser:
                (APP / "work").mkdir(parents=True, exist_ok=True)
                (APP / "work" / "timetable-page.html").write_text(page)
                log("no month chooser found on the timetable page. Its parts:", page_outline(page))
                return [], "I could not find the month chooser on the timetable page."
            now = time.localtime()
            years = sorted(y for y in chooser["years"] if y in (now.tm_year, now.tm_year + 1)) \
                or [now.tm_year]
            log(f"collecting the year: the chooser {'posts' if chooser['post'] else 'asks'} "
                f"'{chooser['month']}'" + (f" and '{chooser['year']}'" if chooser["year"] else "")
                + f" to {chooser['to']}; years {years}")
            got, wrong = [], 0
            have = set(self.state.get("months") or []) if only_missing else set()
            todo = [(y, m) for y in years for m in range(1, 13) if f"{y:04d}-{m:02d}" not in have]
            for go in (1, 2):                     # a second go at any month that failed
                again = []
                for year, month in todo:
                    wanted = f"{year:04d}-{month:02d}"
                    form = dict(chooser["extra"])
                    form[chooser["month"]] = chooser["months"][month]
                    if chooser["year"]:
                        form[chooser["year"]] = chooser["years"].get(year, str(year))
                    if chooser["post"]:
                        page, failure = self.download(chooser["to"], form)
                    else:
                        base = chooser["to"].split("?")[0].split("#")[0]
                        page, failure = self.download(base + "?" + urllib.parse.urlencode(form))
                    days = {}
                    if page is not None:
                        try:
                            # The page says which month it is showing, and each row's
                            # weekday is checked against the calendar, so a month can
                            # never be stored under the wrong name.
                            days = {d: t for d, t in read_month(page).items() if d[:7] == wanted}
                        except Exception as problem:
                            failure = repr(problem)[:200]
                    if len(days) >= 28 and self.store(days):
                        got.append(wanted)
                    else:
                        wrong += 1
                        again.append((year, month))
                        if go == 2 or wrong >= 3 and not got:
                            log(f"did not get {wanted}:", failure or "the page showed a "
                                "different month, or times I could not read")
                        if wrong >= 3 and not got:
                            break             # the chooser is not working as I thought
                    time.sleep(GAP)
                todo = again
                if not got or not todo:
                    break
            if got or (only_missing and not todo):
                with self.lock:
                    # Finished for the month only when this whole year is saved;
                    # otherwise the missing months are asked for again in six hours.
                    saved = set(self.state.get("months") or [])
                    if all(f"{now.tm_year:04d}-{m:02d}" in saved for m in range(1, 13)):
                        self.state["year_fetched"] = time.time()
                    self.save()
                log(f"collected {len(got)} months of the mosque's timetable:", " ".join(sorted(got)))
                return sorted(got), ""
            (APP / "work").mkdir(parents=True, exist_ok=True)
            (APP / "work" / "timetable-page.html").write_text(page or "")
            log("the chooser did not give me other months. Its parts:", page_outline(page or ""))
            return [], "The month chooser did not give me the other months."
        finally:
            self.collecting.release()

    def saved_text(self):
        """One line on how much of the mosque's own timetable is saved."""
        with self.lock:
            days = sorted(self.state["days"])
        today = time.strftime("%Y-%m-%d")
        ahead, last = [d for d in days if d >= today], today
        for day in ahead:                         # how far ahead without a gap
            if apart(day, last) > 1 and day != today:
                break
            last = day
        if not ahead or ahead[0] != today:
            return f"Mosque's own timetable saved: {len(days)} days, but not today's."
        until = time.strftime("%-d %B %Y", time.strptime(last, "%Y-%m-%d"))
        return f"Mosque's own timetable saved up to {until} ({len(days)} days in all)."

    def margin(self, day):
        """The mosque's margins on a day it has published: its time minus the
        worked-out time, for each prayer and sunrise. Kept, as it never changes."""
        if day not in self.margins:
            times, sun = self.state["days"][day], worked_out(day)
            def mosque(name):
                name = name.replace("_gap", "")
                return (times.get(name) or [None])[0] if name in PRAYERS else times.get(name)
            self.margins[day] = {name: (mosque(name), sun[name]) for name in sun}
            self.margins[day] = {name: mosque - calc for name, (mosque, calc)
                                 in self.margins[day].items() if mosque is not None}
        return self.margins[day]

    def times_for(self, date):
        """A day's times as {prayer: [begins, jamaat]}, and how we know them:
        "mosque" (its own timetable), or "worked out" (the sun, plus the
        mosque's margins from the nearest days in the year it has published)."""
        day = time.strftime("%Y-%m-%d", date)
        with self.lock:
            days = dict(self.state["days"])
            if day in days:
                return days[day], "mosque"
            if not days:
                return None, None
            # The three closest days in the year (last year's same date, once we
            # have it), averaged to smooth out the minute rounding.
            ranked = sorted(days, key=lambda d: (apart(d, day), d))
            near, season = ranked[:3], ranked[:14]
            sun = worked_out(day)
            times = {}
            for name in ["sunrise"] + PRAYERS:
                rule = name
                if name in ("fajr", "isha"):
                    # Which rule does the mosque follow at this time of year: the
                    # sun's angle, or a fixed time from sunrise or sunset? The one
                    # whose margin stays steadiest over the nearest fortnight.
                    def spread(key):
                        values = [self.margin(d)[key] for d in season if key in self.margin(d)]
                        return max(values) - min(values) if len(values) >= 3 else 999
                    rule = min((name, name + "_gap"), key=spread)
                gaps = [self.margin(d)[rule] for d in near if rule in self.margin(d)]
                times[name] = round(sun[rule] + sum(gaps) / len(gaps)) if gaps else round(sun[name])
        # Jamaat times are the mosque's choice, so only borrow them from a day
        # within a fortnight of the real date.
        stamp = time.mktime(date)
        close = min(days, key=lambda d: abs(time.mktime(time.strptime(d, "%Y-%m-%d")) - stamp))
        nearby = abs(time.mktime(time.strptime(close, "%Y-%m-%d")) - stamp) <= 14 * 86400
        result = {p: [times[p], days[close][p][1] if nearby else None] for p in PRAYERS}
        result["maghrib"][1] = times["maghrib"]
        result["asr1"], result["sunrise"] = None, times["sunrise"]
        return result, "worked out"

    def begins(self, prayer, date=None):
        """When a prayer begins on a date, in minutes after midnight, or None.
        Other modules use this (the morning recitation follows Fajr)."""
        times, _ = self.times_for(date or time.localtime())
        if not times:
            return None
        if prayer == "asr" and self.state.get("asr") == 1 and times.get("asr1"):
            return times.get("asr1")      # the website now gives only the second time
        return (times.get(prayer) or [None])[0]

    # ------------------------------------------------------------ playing

    def sound_for(self, prayer):
        media = getattr(self.bot, "media", None)
        if not media:
            return None
        names = ([self.state["fajr_sound"]] if prayer == "fajr" else []) + [self.state["sound"]]
        for name in names:
            path = media.find(name)
            if path and path.stem == name:
                return path
        return None

    def volume(self, level=None):
        """Read the speaker volume, or set it. Returns the level before."""
        ok, out, _ = run(["termux-volume"], timeout=20)
        before = None
        try:
            music = next(s for s in json.loads(out or "[]") if s.get("stream") == "music")
            before = music["volume"]
        except (StopIteration, ValueError, KeyError, TypeError):
            pass
        if level is not None:
            run(["termux-volume", "music", str(level)], timeout=20)
        return before

    def play(self, prayer):
        """Play the adhan, pausing whatever is on and carrying it on afterwards."""
        media = getattr(self.bot, "media", None)
        path = self.sound_for(prayer)
        if not media or not path:
            return self.tell_once("nosound", f"It is time for {NAMES[prayer]} but there is no "
                                             "adhan saved. Send me an adhan link, tap 'Save as "
                                             "looping sound' and reply: adhan all")
        quiet = self.state.get("fajr_volume") if prayer == "fajr" else None
        if quiet is None:
            # A quieter recitation may be on; the adhan plays at the usual volume.
            quiet = (getattr(media, "state", None) or {}).get("restore_volume")
        log(f"{NAMES[prayer]}: playing '{path.stem}'")
        with media.speaker:                       # the same queue as voice messages
            before = self.volume(quiet) if quiet is not None else None
            try:
                if shutil.which("play-audio"):
                    media.talking = True          # keeps the loop keeper from interrupting
                    try:
                        busy, paused = media.playing(), time.time()
                        if busy:
                            run(["termux-media-player", "pause"], timeout=20)
                        ok, _, err = run(["play-audio", str(path)],
                                         timeout=media.seconds(path) + 60)
                        if busy:
                            run(["termux-media-player", "play"], timeout=20)
                            media.started_at += time.time() - paused
                    finally:
                        media.talking = False
                    if ok:
                        return
                    log("the second player failed:", err[-200:])
                # Without the second player there is only one player, so the adhan
                # takes it over. A loop (the night sound) starts again by itself
                # afterwards; anything played once (a recitation) is carried on
                # below from where it was.
                was = media.once
                elapsed = time.time() - media.started_at
                earlier = media.find(was) if was else None
                media.once = path.stem
                if not media.start(path):
                    media.once = None
                    self.tell_once("player", f"It is time for {NAMES[prayer]} but the player "
                                             "would not start.", every=3600)
                    return
                media.talking = True              # nothing else may start until it ends
                try:
                    time.sleep(max(5, media.seconds(path)))
                    media.once = None
                    if earlier and earlier.stem == was:
                        self.carry_on(media, earlier, elapsed)
                finally:
                    media.talking = False
            finally:
                if before is not None:
                    self.volume(before)

    @staticmethod
    def carry_on(media, path, elapsed):
        """Restart a recitation from where the adhan interrupted it, by cutting
        off the part already heard (a quick copy, not a re-encode)."""
        if elapsed >= media.seconds(path) - 5:
            return                                # it had all but finished anyway
        rest = APP / "work" / ("carry-on" + path.suffix)
        rest.parent.mkdir(parents=True, exist_ok=True)
        ok, _, _ = run(["ffmpeg", "-hide_banner", "-y", "-ss", f"{max(0, elapsed - 3):.1f}",
                        "-i", str(path), "-vn", "-map", "0:a:0", "-c", "copy", str(rest)],
                       timeout=300)
        media.once = path.stem
        if not ok or not rest.exists() or not media.start(rest):
            media.once = None
            log(f"could not carry on '{path.stem}' after the adhan")
        else:
            log(f"carried on '{path.stem}' from {elapsed / 60:.0f} minutes in")

    def check(self):
        now = time.localtime()
        today, clock = time.strftime("%Y-%m-%d", now), now.tm_hour * 60 + now.tm_min
        # Every six hours normally. After a failed read, half an hour later (the
        # old code tried again every ten seconds, which filled the log).
        last = max(self.state.get("fetched", 0), self.tried)
        wait = REFRESH if today in self.state["days"] and \
            time.time() - self.state.get("fetched", 0) < REFRESH else RETRY
        if time.time() - last > wait:
            if not self.fetch() and today not in self.state["days"]:
                self.tell_once("site", f"{MOSQUE}'s website is not answering and I do not have "
                                       "its timetable for today, so the adhan is using times "
                                       "worked out on the phone and matched to the mosque's "
                                       "(usually within a minute or two). Send /adhan to see "
                                       "them. Nothing for you to do; I keep trying the website.",
                               every=7 * 86400)
        # The whole year, once a month, in the background so the adhan is never
        # held up. If it fails, try again in six hours.
        if time.time() - self.state.get("year_fetched", 0) > YEARLY and \
                time.time() - self.year_tried > REFRESH and self.down_since is None:
            self.year_tried = time.time()
            # Never done, or not finished: only the months still missing. Otherwise
            # the monthly check of everything, in case the mosque revised a time.
            threading.Thread(target=self.collect_year, daemon=True,
                             kwargs={"only_missing": not self.state.get("year_fetched")}).start()
        if not self.state["on"] or self.state.get("skip") == today:
            return
        with self.lock:
            done = self.state["done"].setdefault(today, [])
        for prayer in PRAYERS:
            if prayer in done or not self.state["prayers"].get(prayer):
                continue
            at = self.begins(prayer, now)
            if at is None or not at <= clock <= at + LATE:
                continue
            with self.lock:
                done.append(prayer)
                self.state["done"] = {today: done}       # forget earlier days
                self.save()
            threading.Thread(target=self.play, args=(prayer,), daemon=True).start()

    def keeper(self):
        time.sleep(5)
        while True:
            try:
                self.check()
            except Exception as problem:
                log("keeper error:", repr(problem))
            time.sleep(TICK)

    # ------------------------------------------------------------ chat

    def today_text(self):
        now = time.localtime()
        times, own = self.times_for(now)
        if not times:
            return (f"I have no prayer times yet. I read them from {MOSQUE}'s website; send "
                    "/adhan refresh to try now.")
        clock = now.tm_hour * 60 + now.tm_min
        lines = [f"🕌 {MOSQUE}, today" + ("" if own == "mosque" else
                                           " (worked out on the phone and matched to the "
                                           "mosque's timetable, as I do not have today's from "
                                           "its website)"),
                 "Prayer: begins / jamaat"]
        upcoming = None
        for prayer in PRAYERS:
            begin = self.begins(prayer, now)
            jamaat = times[prayer][1]
            mark = "🔊" if self.state["on"] and self.state["prayers"].get(prayer) else "🔇"
            lines.append(f"{mark} {NAMES[prayer]}: {clock_text(begin) if begin else '?'} / "
                         f"{clock_text(jamaat) if jamaat else '?'}")
            if prayer == "fajr" and times.get("sunrise"):
                lines.append(f"     Sunrise: {clock_text(times['sunrise'])}")
            if upcoming is None and begin and begin > clock and mark == "🔊":
                upcoming = f"Next adhan: {NAMES[prayer]} at {clock_text(begin)}"
        lines.append("")
        if not self.state["on"]:
            lines.append("The adhan is switched off. Send /adhan on to switch it back on.")
        elif self.state.get("skip") == time.strftime("%Y-%m-%d", now):
            lines.append("Silenced for the rest of today. It plays again from tomorrow's Fajr.")
        elif upcoming:
            lines.append(upcoming)
        missing = [n for n in (self.state["sound"],) if not self.sound_for("dhuhr")]
        if missing:
            lines.append("\n⚠️ No adhan recording saved yet. Send me a link, tap 'Save as "
                         "looping sound' and reply: adhan all")
        elif not self.sound_for("fajr") or self.sound_for("fajr").stem != self.state["fajr_sound"]:
            lines.append("Fajr uses the same adhan. For its own one, save it as: adhanfajr all")
        if self.state.get("fajr_volume") is not None:
            lines.append(f"Fajr plays at volume {self.state['fajr_volume']}.")
        lines.append(self.saved_text())
        lines.append("Asr: " + ("first time (Shafi'i)" if self.state.get("asr") == 1
                                else "second time (Hanafi), as the mosque's jamaat follows"))
        return "\n".join(lines)

    def add_commands(self):
        bot = self.bot

        @bot.command("adhan", "The adhan on UKIM Sparkbrook's times: /adhan shows today, "
                              "/adhan on or off, /adhan fajr off, /adhan skip, /adhan test")
        def adhan(msg, args):
            words = args.lower().split()
            if not words:
                return msg.reply(self.today_text())
            first, rest = words[0], words[1:]
            if first in ("on", "off"):
                with self.lock:
                    self.state["on"] = first == "on"
                    self.state["skip"] = None
                    self.save()
                return msg.reply(f"Adhan switched {first}.\n\n" + self.today_text())
            if first in ("skip", "silence", "quiet"):
                with self.lock:
                    self.state["skip"] = time.strftime("%Y-%m-%d")
                    self.save()
                return msg.reply("No adhan for the rest of today. It plays again from "
                                 "tomorrow's Fajr.")
            if first in ("zuhr", "dhuhr", "duhr") or first in PRAYERS:
                prayer = "dhuhr" if first in ("zuhr", "duhr") else first
                if rest[:1] == ["volume"] and prayer == "fajr":
                    level = rest[1] if len(rest) > 1 else ""
                    if level in ("off", "normal"):
                        value = None
                    elif level.isdigit() and 0 <= int(level) <= 15:
                        value = int(level)
                    else:
                        return msg.reply("Use a number from 0 to 15 (the phone's own volume "
                                         "steps), for example:\n/adhan fajr volume 5\n"
                                         "or /adhan fajr volume normal")
                    with self.lock:
                        self.state["fajr_volume"] = value
                        self.save()
                    return msg.reply("Fajr will play at the normal volume." if value is None
                                     else f"Fajr will play at volume {value}, then the volume "
                                          "goes back to how it was.")
                if rest[:1] not in (["on"], ["off"]):
                    return msg.reply(f"Use /adhan {prayer} on or /adhan {prayer} off")
                with self.lock:
                    self.state["prayers"][prayer] = rest[0] == "on"
                    self.save()
                return msg.reply(f"{NAMES[prayer]} adhan {rest[0]}.\n\n" + self.today_text())
            if first == "asr" or first.startswith("hanafi") or first.startswith("shafi"):
                which = 1 if (rest[:1] == ["1"] or first.startswith("shafi")) else 2
                with self.lock:
                    self.state["asr"] = which
                    self.save()
                return msg.reply(self.today_text())
            if first == "test":
                prayer = "fajr" if rest[:1] == ["fajr"] else "dhuhr"
                if not self.sound_for(prayer):
                    return msg.reply("No adhan recording saved yet. Send me a link, tap 'Save "
                                     "as looping sound' and reply: adhan all")
                threading.Thread(target=self.play, args=(prayer,), daemon=True).start()
                return msg.reply(f"Playing the {'Fajr ' if prayer == 'fajr' else ''}adhan now.")
            if first in ("year", "all", "full"):
                def work():
                    got, note = self.collect_year()
                    if got:
                        return msg.reply(f"Read {len(got)} months from {MOSQUE}'s website: "
                                         + ", ".join(time.strftime("%b %Y", time.strptime(m, "%Y-%m"))
                                                     for m in got) + ".\n\n" + self.saved_text())
                    msg.reply(f"{note} The adhan carries on with the times I have.\n\n"
                              + self.saved_text())
                    saved = APP / "work" / "timetable-page.html"
                    if "chooser" in note and saved.exists() and hasattr(msg, "reply_file"):
                        msg.reply_file(saved, "This is the timetable page as I received it. "
                                              "Forward it to Claude so the code can be taught "
                                              "its layout.")
                threading.Thread(target=work, daemon=True).start()
                return msg.reply("Collecting the whole year from the website, a month at a "
                                 "time. This takes a minute or two; I will tell you what I got.")
            if first == "refresh":
                got = self.fetch()
                return msg.reply((f"Read {got} days from {MOSQUE}'s website.\n\n" if got else
                                  "The website did not answer. I will keep trying.\n\n")
                                 + self.today_text())
            if first == "sound" and len(rest) == 2 and rest[0] in ("all", "fajr"):
                media = getattr(self.bot, "media", None)
                path = media.find(rest[1]) if media else None
                if not path:
                    return msg.reply("I could not tell which saved sound you mean. Send /sounds "
                                     "for the list.")
                with self.lock:
                    self.state["fajr_sound" if rest[0] == "fajr" else "sound"] = path.stem
                    self.save()
                return msg.reply(f"The {'Fajr ' if rest[0] == 'fajr' else ''}adhan is now "
                                 f"'{path.stem}'.")
            msg.reply("Examples:\n/adhan - today's times\n/adhan off, /adhan on\n"
                      "/adhan fajr off - one prayer\n/adhan skip - silence the rest of today\n"
                      "/adhan fajr volume 5 - a quieter Fajr\n/adhan test or /adhan test fajr\n"
                      "/adhan asr 1 - use the first Asr time\n/adhan refresh - read the "
                      "website now\n/adhan year - collect the whole year's timetable\n/adhan sound all NAME or /adhan sound fajr NAME - choose "
                      "the recordings")


def register(bot):
    Adhan(bot)
