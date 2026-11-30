"""Phone alerts: sends the adhan and other alerts to the Centre Alerts app on your phone.

How it works, simply:
  - The command centre "publishes" a short message to a relay service called ntfy
    (ntfy.sh, free and open source). The app on your phone stays connected to the same
    relay and receives the message within a second or two, at home or out.
  - The link between them is a "topic": a long private name, like a secret channel.
    Anyone who knows it could read or send messages on it, so keep it to yourself.
  - It watches the adhan module, so whenever the adhan plays here, your phone hears too.
    No change to adhan.py is needed.
  - Every hour it sends a silent check-in. If the phone stops hearing them for three
    hours, the app warns you that the command centre may be off.
  - It also sends the phone the next three days' adhan times (whenever they change, and
    every few hours). The phone sets its own alarm for each one, so the adhan still plays
    on time if the phone's internet connection was asleep. It never plays twice.

Commands:
  /phone                 the topic to type into the app, and the status
  /phone test            send a test adhan (plays in full if the app is in Home mode)
  /phone test alert      send a test alert
  /phone off | on        stop or restart sending to the phone
  /phone alerts on|off   also send the phone every alert the bot sends you here
  /phone sounds          send the adhan recordings here, to save onto your phone
  /phone times           send the phone the coming adhan times now, and show them
  /phone file NAME       send a command centre file here, e.g. /phone file adhan.py
  /phone fetch           try reading the mosque's timetable page like a browser, and
                         send the page here (to fix website problems remotely)
  /phone newtopic        make a new private topic (then update the app)

Other modules can send to the phone too:  bot.phone.push("alert", "Title", "Text")
"""
import json
import secrets
import threading
import time
import urllib.request
from pathlib import Path

APP = Path.home() / ".centre"
STATE = APP / "phone.json"
ADHAN_STATE = APP / "adhan.json"
MOSQUE = "UKIM Sparkbrook"
PRAYERS = ["fajr", "dhuhr", "asr", "maghrib", "isha"]
NAMES = {"fajr": "Fajr", "dhuhr": "Dhuhr", "asr": "Asr", "maghrib": "Maghrib", "isha": "Isha"}
PING_EVERY = 3600
SCHEDULE_EVERY = 6 * 3600
SCHEDULE_DAYS = 3
WATCH_EVERY = 3
TIMETABLE = "https://www.sparkbrookmasjid.co.uk/timetable/"
BROWSER = {
    "User-Agent": "Mozilla/5.0 (Linux; Android 15; SM-F966B) AppleWebKit/537.36 "
                  "(KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-GB,en;q=0.9",
}
AUDIO = {".mp3", ".m4a", ".aac", ".ogg", ".opus", ".wav", ".flac", ".webm"}


def log(*parts):
    print(time.strftime("%d %b %H:%M:%S"), "phone:", *parts, flush=True)


def leaves(value, path=""):
    """Every single value inside a JSON structure, as 'where=what' text.

    Used to spot what's new in the adhan module's record of adhans it has played,
    whatever shape that record takes.
    """
    if isinstance(value, dict):
        for key, inner in value.items():
            yield from leaves(inner, f"{path}/{key}")
    elif isinstance(value, list):
        for inner in value:
            yield from leaves(inner, path)
    else:
        yield f"{path}={value}"


def clock(value):
    """A prayer time in whatever form the adhan module keeps it -> 'HH:MM', or None."""
    if isinstance(value, (list, tuple)):
        value = value[0] if value else None
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, (int, float)):
        minutes = int(value)
        return f"{minutes // 60:02d}:{minutes % 60:02d}" if 0 <= minutes < 1440 else None
    text = str(value).strip().lower()
    pm = text.endswith("pm")
    text = text.replace("am", "").replace("pm", "").strip()
    try:
        hours, minutes = (int(part) for part in text.split(":")[:2])
    except ValueError:
        return None
    if pm and hours < 12:
        hours += 12
    return f"{hours:02d}:{minutes:02d}" if 0 <= hours < 24 and 0 <= minutes < 60 else None


def timetable(adhan, module=None):
    """The next few days' adhan times, respecting /adhan off, skip and per-prayer switches.

    module is the running adhan module (bot.adhan). Asking it gives exactly the times the
    command centre will play, including days it works out from the sun when the mosque's
    website is down. Without it, only days stored from the website are sent."""
    if not adhan.get("on", True):
        return {}
    days = adhan.get("days") or {}
    switches = adhan.get("prayers") or {}
    skip = str(adhan.get("skip") or "")
    out = {}
    for ahead in range(SCHEDULE_DAYS):
        moment = time.localtime(time.time() + ahead * 86400)
        date = time.strftime("%Y-%m-%d", moment)
        day = days.get(date)
        times = {}
        for prayer in PRAYERS:
            if switches.get(prayer) is False:
                continue
            value = None
            if module is not None and hasattr(module, "begins"):
                try:
                    value = module.begins(prayer, moment)
                except Exception as problem:
                    log("adhan module could not give", prayer, date, problem)
            if value is None and isinstance(day, dict):
                value = day.get(prayer)
                if prayer == "asr" and adhan.get("asr") == 1 and day.get("asr1") is not None:
                    value = day.get("asr1")
            hm = clock(value)
            if hm:
                times[prayer] = hm
        if skip and date in skip:
            continue
        if times:
            out[date] = times
    return out


def prayers_in(text):
    text = text.lower()
    found = [p for p in PRAYERS if p in text]
    if not found and "zuhr" in text:
        found = ["dhuhr"]
    return found


class Phone:
    def __init__(self, bot):
        self.bot = bot
        try:
            self.state = json.loads(STATE.read_text())
        except (OSError, ValueError):
            self.state = {}
        self.state.setdefault("server", "https://ntfy.sh")
        self.state.setdefault("topic", self.new_topic())
        self.state.setdefault("on", True)
        self.state.setdefault("alerts", False)
        self.state.setdefault("last", "")
        self.save()
        self.lock = threading.Lock()
        self.recent = {}          # prayer -> when we last pushed it, to avoid doubles
        self.sent_schedule = None
        self.schedule_at = 0

    @staticmethod
    def new_topic():
        return "centre-" + secrets.token_hex(8)

    def save(self):
        APP.mkdir(parents=True, exist_ok=True)
        STATE.write_text(json.dumps(self.state, indent=2))
        try:
            STATE.chmod(0o600)
        except OSError:
            pass

    # ---------------------------------------------------------------- sending

    def push(self, kind, title, message="", tags=(), wait=False):
        """kind is 'adhan', 'recitation', 'alert' or 'ping'. Sends in the background."""
        if not self.state.get("on"):
            return False
        body = {
            "topic": self.state["topic"],
            "title": title,
            "message": message or title,
            "tags": ["centre", kind] + [t for t in tags if t],
            "priority": {"adhan": 5, "ping": 1, "schedule": 1}.get(kind, 3),
        }
        if wait:
            return self.send(body)
        threading.Thread(target=self.send, args=(body,), daemon=True).start()
        return True

    def send(self, body):
        data = json.dumps(body).encode()
        for attempt in range(4):
            try:
                request = urllib.request.Request(
                    self.state["server"].rstrip("/") + "/", data=data, method="POST",
                    headers={"Content-Type": "application/json", "User-Agent": "centre"})
                with urllib.request.urlopen(request, timeout=20) as reply:
                    reply.read()
                if body["tags"][1] not in ("ping", "schedule"):
                    self.state["last"] = time.strftime("%a %H:%M ") + body["title"]
                    self.save()
                return True
            except Exception as problem:
                log("send failed:", problem)
                time.sleep(2 + attempt * 5)
        return False

    # ---------------------------------------------------------------- watching

    def ping_forever(self):
        while True:
            self.push("ping", "Check-in", "The command centre is on.")
            time.sleep(PING_EVERY)

    def send_schedule(self, adhan, force=False):
        """Send the coming adhan times if they changed, or every few hours anyway."""
        try:
            days = timetable(adhan, getattr(self.bot, "adhan", None))
        except Exception as problem:
            return log("could not read the timetable:", problem)
        due = time.time() - self.schedule_at > SCHEDULE_EVERY
        if days == self.sent_schedule and not (force or due):
            return
        body = json.dumps({"mosque": MOSQUE, "days": days}, separators=(",", ":"))
        if self.push("schedule", "Prayer times", body, wait=True):
            self.sent_schedule, self.schedule_at = days, time.time()
            log(f"sent the phone {len(days)} days of adhan times")

    def watch_adhan(self):
        """Push to the phone whenever the adhan module records an adhan as played,
        and keep the phone's copy of the timetable up to date."""
        seen, stamp, adhan = None, None, None
        while True:
            time.sleep(WATCH_EVERY)
            try:
                changed = ADHAN_STATE.stat().st_mtime
            except OSError:
                continue
            if changed == stamp:
                if adhan is not None and time.time() - self.schedule_at > SCHEDULE_EVERY:
                    self.send_schedule(adhan)
                continue
            stamp = changed
            try:
                adhan = json.loads(ADHAN_STATE.read_text())
                done = adhan.get("done", {})
            except (OSError, ValueError):
                continue          # caught it mid-write; the next look will see it
            self.send_schedule(adhan)
            now_seen = set(leaves(done))
            if seen is None:      # first look: just remember what's already there
                seen = now_seen
                continue
            new = now_seen - seen
            seen = now_seen
            for prayer in {p for item in new for p in prayers_in(item)}:
                self.adhan(prayer)

    def adhan(self, prayer):
        with self.lock:
            if time.time() - self.recent.get(prayer, 0) < 30 * 60:
                return
            self.recent[prayer] = time.time()
        name = NAMES.get(prayer, prayer.title())
        log("adhan", name)
        self.push("adhan", f"{name} adhan", f"{MOSQUE} · {time.strftime('%H:%M')}", [prayer])

    # ---------------------------------------------------------------- commands

    def status_text(self):
        s = self.state
        return (f"📱 Phone alerts are {'ON' if s['on'] else 'OFF'}.\n\n"
                f"Topic (paste into Centre Alerts › Connection):\n{s['topic']}\n\n"
                f"Relay: {s['server']}\n"
                f"Bot alerts copied to the phone: {'yes' if s['alerts'] else 'no'} "
                f"(/phone alerts on)\n"
                f"Last sent: {s['last'] or 'nothing yet'}\n\n"
                "/phone test · /phone sounds · /phone off")

    def sounds(self, msg):
        found = []
        for path in sorted(APP.rglob("*")):
            if path.is_file() and path.suffix.lower() in AUDIO and \
                    path.stem.lower() in ("adhan", "adhanfajr"):
                found.append(path)
        if not found:
            return msg.reply("I couldn't find the saved adhan recordings in the command "
                             "centre's folder. Send the app the same recording another way, "
                             "e.g. download it on the phone.")
        for path in found:
            label = "Fajr adhan" if path.stem.lower() == "adhanfajr" else "Adhan"
            try:
                msg.reply_file(str(path), f"{label}: save this to your phone, then choose it in "
                                          "Centre Alerts › Adhan sound.")
            except Exception as problem:
                msg.reply(f"Couldn't send {path.name}: {problem}")

    def send_file(self, msg, name):
        """Send a file from the command centre's folder (and only from there)."""
        name = name.strip().strip("/")
        if not name:
            return msg.reply("Which file? e.g. /phone file adhan.py")
        root = APP.resolve()
        exact = (root / name).resolve()
        if exact.is_file() and root in exact.parents:
            found = [exact]
        else:
            found = [p for p in sorted(root.rglob(Path(name).name)) if p.is_file()]
        if not found:
            return msg.reply(f"No file called {name} in the command centre's folder.")
        for path in found[:3]:
            if path.stat().st_size > 45 * 1024 * 1024:
                msg.reply(f"{path.name} is too big for Telegram.")
                continue
            try:
                msg.reply_file(str(path), str(path.relative_to(root)))
            except Exception as problem:
                msg.reply(f"Couldn't send {path.name}: {problem}")

    def fetch_test(self, msg):
        """Read the timetable page two ways and report which works."""
        import urllib.error
        results, page = [], None
        for label, headers in (("plain", {"User-Agent": "Python-urllib"}), ("like a browser", BROWSER)):
            try:
                request = urllib.request.Request(TIMETABLE, headers=headers)
                with urllib.request.urlopen(request, timeout=30) as reply:
                    body = reply.read().decode("utf-8", "replace")
                ok = "time table" in body.lower() or "timetable" in body.lower()
                captcha = "captcha" in body.lower()
                results.append(f"{label}: answered ({len(body) // 1024} KB)"
                               + (", security check page" if captcha else "")
                               + ("" if ok else ", but no timetable in it"))
                if page is None or label != "plain":
                    page = body
            except urllib.error.HTTPError as problem:
                results.append(f"{label}: refused ({problem.code} {problem.reason})")
            except Exception as problem:
                results.append(f"{label}: failed ({problem})")
            time.sleep(3)
        msg.reply("🕌 Reading the mosque's timetable page from the command centre:\n"
                  + "\n".join(results))
        if page:
            work = APP / "work"
            work.mkdir(parents=True, exist_ok=True)
            saved = work / "timetable-page.html"
            saved.write_text(page)
            try:
                msg.reply_file(str(saved), "The timetable page as the command centre sees it")
            except Exception as problem:
                msg.reply(f"Saved it, but couldn't send it: {problem}")

    def command(self, msg, args):
        words = args.lower().split()
        word = words[0] if words else ""
        if word == "test":
            if not self.state["on"]:
                return msg.reply("Phone alerts are off. /phone on first.")
            kind = "alert" if len(words) > 1 and words[1].startswith("alert") else "adhan"
            if kind == "adhan":
                ok = self.push("adhan", "Test adhan", f"{MOSQUE} · test", ["test"], wait=True)
            else:
                ok = self.push("alert", "Test alert", "If you can read this, alerts work.", wait=True)
            return msg.reply("✅ Sent. Your phone should react in a second or two." if ok else
                             "❌ Couldn't reach the relay. Is the command centre online?")
        if word in ("on", "off"):
            self.state["on"] = word == "on"
            self.save()
            return msg.reply(f"Phone alerts {word}.")
        if word == "alerts" and len(words) > 1 and words[1] in ("on", "off"):
            self.state["alerts"] = words[1] == "on"
            self.save()
            return msg.reply("Every alert the bot sends you here will also go to the phone."
                             if self.state["alerts"] else "Bot alerts stay in Telegram only.")
        if word == "sounds":
            return self.sounds(msg)
        if word == "file":
            return self.send_file(msg, args.split(None, 1)[1] if len(args.split()) > 1 else "")
        if word == "fetch":
            msg.reply("Trying the mosque's website (about 30 seconds)…")
            return threading.Thread(target=self.fetch_test, args=(msg,), daemon=True).start()
        if word in ("times", "schedule"):
            try:
                adhan = json.loads(ADHAN_STATE.read_text())
            except (OSError, ValueError):
                return msg.reply("I couldn't read the adhan module's timetable.")
            self.sent_schedule = None
            self.send_schedule(adhan, force=True)
            days = timetable(adhan, getattr(self.bot, "adhan", None))
            if not days:
                return msg.reply("No adhan times to send (the adhan may be off, or the "
                                 "timetable has no days stored).")
            lines = [f"{d}: " + ", ".join(f"{NAMES[p]} {t}" for p, t in times.items())
                     for d, times in days.items()]
            return msg.reply("📱 Sent the phone these adhan times:\n" + "\n".join(lines))
        if word == "newtopic":
            self.state["topic"] = self.new_topic()
            self.save()
            return msg.reply("New topic made. Paste it into Centre Alerts › Connection:\n"
                             + self.state["topic"])
        msg.reply(self.status_text())


def register(bot):
    phone = Phone(bot)
    bot.phone = phone

    @bot.command("phone", "Alerts on your phone: /phone, /phone test, /phone sounds",
                 owner_only=True)
    def phone_command(msg, args):
        phone.command(msg, args)

    # Copy the bot's alerts to the phone too, when /phone alerts on.
    original = getattr(bot, "tell_owner", None)
    if callable(original):
        def tell_owner(text, *more, **named):
            if phone.state.get("alerts"):
                first, _, rest = str(text).partition("\n")
                phone.push("alert", first[:120] or "Command centre", rest[:1500])
            return original(text, *more, **named)
        bot.tell_owner = tell_owner

    # A dropped connection to Telegram ("connection reset by peer") is usually a passing
    # blip. Try again a couple of times instead of failing straight away.
    tg = getattr(bot, "tg", None)
    raw_call = getattr(tg, "call", None)
    if callable(raw_call) and not getattr(raw_call, "_retries", False):
        import urllib.error

        def call(method, *more, **named):
            for attempt in range(3):
                try:
                    return raw_call(method, *more, **named)
                except urllib.error.HTTPError:
                    raise                       # Telegram answered: retrying won't help
                except (urllib.error.URLError, ConnectionError, TimeoutError) as problem:
                    if attempt == 2 or method == "getUpdates":
                        raise
                    log(f"Telegram {method} failed ({problem}); trying again")
                    time.sleep(2 + attempt * 3)
        call._retries = True
        tg.call = call

    threading.Thread(target=phone.ping_forever, daemon=True).start()
    threading.Thread(target=phone.watch_adhan, daemon=True).start()
    log("ready, topic", phone.state["topic"])
