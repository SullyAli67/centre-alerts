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

Commands:
  /phone                 the topic to type into the app, and the status
  /phone test            send a test adhan (plays in full if the app is in Home mode)
  /phone test alert      send a test alert
  /phone off | on        stop or restart sending to the phone
  /phone alerts on|off   also send the phone every alert the bot sends you here
  /phone sounds          send the adhan recordings here, to save onto your phone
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
WATCH_EVERY = 3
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
            "priority": {"adhan": 5, "ping": 1}.get(kind, 3),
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
                if body["tags"][1] != "ping":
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

    def watch_adhan(self):
        """Push to the phone whenever the adhan module records an adhan as played."""
        seen, stamp = None, None
        while True:
            time.sleep(WATCH_EVERY)
            try:
                changed = ADHAN_STATE.stat().st_mtime
            except OSError:
                continue
            if changed == stamp:
                continue
            stamp = changed
            try:
                done = json.loads(ADHAN_STATE.read_text()).get("done", {})
            except (OSError, ValueError):
                continue          # caught it mid-write; the next look will see it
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
            result = original(text, *more, **named)
            if phone.state.get("alerts"):
                first, _, rest = str(text).partition("\n")
                phone.push("alert", first[:120] or "Command centre", rest[:1500])
            return result
        bot.tell_owner = tell_owner

    threading.Thread(target=phone.ping_forever, daemon=True).start()
    threading.Thread(target=phone.watch_adhan, daemon=True).start()
    log("ready, topic", phone.state["topic"])
