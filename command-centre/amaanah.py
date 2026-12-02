"""Amaanah: the family app's connection to the command centre.

What it does, simply:
  - Runs a small private web service on the home Wi-Fi (port 8820) that only
    paired phones can use. Each phone is paired once with a code from
    /amaanah pair NAME, so the command centre knows whose phone is asking.
  - Lets the app use every bot command and button exactly as Telegram does:
    the bot's replies come back to the app instead of to Telegram.
  - Keeps the family's shared things: lists, tasks, the baby log, money and
    games. They are stored on this phone (in ~/.centre/amaanah.json), not in
    anyone's cloud.
  - Sends reminders to the right person's phone: a task when it's due, a task
    someone gave you, a bill coming up, your turn in a game.

Commands (owner):
  /amaanah                the address and who is paired
  /amaanah pair NAME      a pairing code for NAME's phone (e.g. /amaanah pair Sully)
  /amaanah unpair NAME    stop NAME's phone using it
"""
import base64
import json
import os
import re
import secrets
import socket
import sys
import threading
import time
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

APP = Path.home() / ".centre"
STATE = APP / "amaanah.json"
PORT = int(os.environ.get("CENTRE_AMAANAH_PORT", "8820"))
CHAT_BASE = -770000000           # pretend chat numbers for each phone (never real Telegram chats)
WAIT_FIRST = 8.0                 # seconds to wait for the bot's first reply
WAIT_QUIET = 1.5                 # then stop once it has been quiet this long
FEED_KEEP = 200
SCENES = ["movie", "evening", "dinner", "bright", "nightlight", "goodnight"]
JABS = ["8 weeks", "12 weeks", "16 weeks", "1 year", "18 months", "3 years 4 months"]


def ours(chat):
    """Is this one of the app's pretend chats (not a real Telegram chat)?"""
    return isinstance(chat, int) and CHAT_BASE - 1000 <= chat <= CHAT_BASE


def log(*parts):
    print(time.strftime("%d %b %H:%M:%S"), "amaanah:", *parts, flush=True)


def now():
    return time.time()


def new_id():
    return secrets.token_hex(5)


def home_address():
    """This phone's address on the home Wi-Fi (no data is sent to work it out)."""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("192.168.0.1", 9))
            return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"


class FakeMessage:
    """Looks like a Telegram message to the bot's modules, but the replies go
    to the app."""

    def __init__(self, bridge, device, text):
        self.bot, self.bridge = bridge.bot, bridge
        self.chat = device["chat"]
        self.user = bridge.bot.config.get("owner", 0)
        self.name = device["name"]
        self.text = text
        self.update_id = 0
        self.raw = {"chat": {"id": self.chat}, "from": {"id": self.user, "first_name": self.name},
                    "text": text, "date": int(now()), "message_id": 0}

    def reply(self, text):
        self.bridge.capture(self.chat, str(text))

    def reply_file(self, path, caption=""):
        self.bridge.capture(self.chat, caption or Path(path).name, file=str(path))


class Amaanah:
    def __init__(self, bot):
        self.bot = bot
        self.lock = threading.RLock()
        try:
            self.state = json.loads(STATE.read_text())
        except (OSError, ValueError):
            self.state = {}
        s = self.state
        s.setdefault("devices", {})
        s.setdefault("lists", [{"id": new_id(), "name": "Shopping", "items": []}])
        s.setdefault("tasks", [])
        s.setdefault("baby", {"name": "", "born": "", "log": [], "milestones": [],
                              "jabs": [{"id": new_id(), "text": j, "done": ""} for j in JABS]})
        s.setdefault("money", {"expenses": [], "bills": [], "budgets": {}})
        s.setdefault("games", [])
        s.setdefault("version", 1)
        self.save()
        self.feed = []               # [(seq, chat, reply dict)]
        self.seq = 0
        self.files = {}              # id -> path, for files the bot sends back
        self.status_cache = (0, {})
        self.links_cache = (0, {})
        self.hook_telegram()

    # ------------------------------------------------------------ storage

    def save(self):
        with self.lock:
            APP.mkdir(parents=True, exist_ok=True)
            spare = STATE.with_suffix(".tmp")
            spare.write_text(json.dumps(self.state, indent=1))
            spare.chmod(0o600)
            spare.replace(STATE)

    def changed(self):
        self.state["version"] = self.state.get("version", 0) + 1
        self.save()

    def people(self):
        names = []
        for device in self.state["devices"].values():
            if device["name"] not in names:
                names.append(device["name"])
        return names

    def device_for(self, token):
        return self.state["devices"].get(token or "")

    # ------------------------------------------------------------ the bot bridge

    def hook_telegram(self):
        """Catch the bot's replies to the app's pretend chats, and pass everything
        else on to Telegram as normal."""
        tg = self.bot.tg
        real_call, real_file = tg.call, getattr(tg, "send_file", None)
        bridge = self

        def call(method, *more, **named):
            chat = named.get("chat_id")
            if ours(chat):
                if method == "sendMessage":
                    markup = named.get("reply_markup") or {}
                    rows = markup.get("keyboard") or []
                    buttons = [b.get("text", "") if isinstance(b, dict) else str(b)
                               for row in rows for b in row]
                    bridge.capture(chat, named.get("text", ""), buttons=buttons)
                return {"message_id": 0, "ok": True}
            return real_call(method, *more, **named)

        def send_file(chat, path, caption=""):
            if ours(chat):
                return bridge.capture(chat, caption or Path(path).name, file=str(path))
            return real_file(chat, path, caption)

        tg.call = call
        if real_file:
            tg.send_file = send_file

    def capture(self, chat, text, buttons=None, file=None):
        with self.lock:
            self.seq += 1
            reply = {"seq": self.seq, "text": text, "buttons": buttons or [], "at": now()}
            if file:
                fid = new_id()
                self.files[fid] = file
                reply["file"] = fid
            self.feed.append((self.seq, chat, reply))
            del self.feed[:-FEED_KEEP]

    def replies_after(self, chat, seq):
        with self.lock:
            return [r for s, c, r in self.feed if c == chat and s > seq]

    def say(self, device, text):
        """Do what Telegram would do with this message, and gather the replies."""
        with self.lock:
            start = self.seq
        msg = FakeMessage(self, device, text)

        def work():
            try:
                if text.startswith("/"):
                    word, _, rest = text[1:].partition(" ")
                    entry = self.bot.commands.get(word.split("@")[0].lower())
                    if not entry:
                        return msg.reply("I do not know that command.")
                    return entry[0](msg, rest.strip())
                for handler in getattr(self.bot, "text_handlers", []):
                    if handler(msg):
                        return
                msg.reply("I didn't understand that. Try a command, like /help.")
            except Exception as problem:
                log("error running", repr(text[:60]), problem)
                msg.reply(f"Something went wrong: {problem}")

        threading.Thread(target=work, daemon=True).start()
        deadline, quiet_since = now() + WAIT_FIRST, None
        while now() < deadline:
            time.sleep(0.2)
            got = self.replies_after(device["chat"], start)
            if got:
                if quiet_since is None or len(got) != quiet_since[0]:
                    quiet_since = (len(got), now())
                elif now() - quiet_since[1] > WAIT_QUIET:
                    break
        return self.replies_after(device["chat"], start), start

    def run_quietly(self, text):
        """Run a command for the app's own use and return its reply text."""
        device = {"name": "Amaanah", "chat": CHAT_BASE - 999}
        replies, _ = self.say(device, text)
        return "\n".join(r["text"] for r in replies)

    # ------------------------------------------------------------ house status

    def refresh_house(self):
        """Ask the heating and the speaker how they are (a few seconds), in the background."""
        texts = {}
        for key, command in (("heating", "/heating"), ("playing", "/playing")):
            if command[1:] in self.bot.commands:
                device = {"name": "Amaanah", "chat": CHAT_BASE - 999}
                replies, _ = self.say(device, command)
                text = "\n".join(r["text"] for r in replies if not r["buttons"])
                texts[key] = "\n".join(text.strip().splitlines()[:4])
        self.status_cache = (now(), texts)
        self.refreshing = False

    def status(self, fresh=False):
        """The house at a glance. Switches are read directly (instant); heating and
        the speaker are asked in the background and kept for a minute."""
        stamp, texts = self.status_cache
        if (fresh or now() - stamp > 60) and not getattr(self, "refreshing", False):
            self.refreshing = True
            threading.Thread(target=self.refresh_house, daemon=True).start()
        result = {"heating": texts.get("heating", "Checking…" if not stamp else ""),
                  "playing": texts.get("playing", "Checking…" if not stamp else ""), "scenes": SCENES}
        adhan = getattr(self.bot, "adhan", None)
        if adhan is not None:
            st = adhan.state
            result["adhan"] = {"on": bool(st.get("on", True)),
                               "prayers": dict(st.get("prayers", {})),
                               "skip": st.get("skip") == time.strftime("%Y-%m-%d")}
        phone = getattr(self.bot, "phone", None)
        if phone is not None:
            result["alerts_to_phones"] = bool(phone.state.get("alerts"))
        return result

    def links(self):
        stamp, cached = self.links_cache
        if now() - stamp < 600 and cached:
            return cached
        found = {}
        storage = getattr(self.bot, "storage", None)
        if storage is not None and hasattr(storage, "page_address"):
            try:
                found["library"] = storage.page_address()      # the film library's own page
            except Exception as problem:
                log("library address:", problem)
        for key, command in (("library", "/home"), ("controls", "/controls")):
            if key in found:
                continue
            if command[1:] in self.bot.commands:
                urls = re.findall(r"https?://[^\s)>\]]+", self.run_quietly(command))
                lan = [u for u in urls if re.match(r"https?://(192\.168|10\.|172\.)", u)]
                if lan or urls:
                    found[key] = (lan or urls)[0].rstrip(".,")
        self.links_cache = (now(), found)
        return found

    # ------------------------------------------------------------ pushes to phones

    def push(self, who, title, message, kind="alert"):
        phone = getattr(self.bot, "phone", None)
        if phone is None:
            return
        tags = ["for-" + w.lower() for w in ([who] if isinstance(who, str) else who) if w]
        phone.push(kind, title, message, tags)

    # ------------------------------------------------------------ shared data

    def act(self, device, body):
        """One change from the app. Returns an error text, or None."""
        me = device["name"]
        a = body.get("action", "")
        s = self.state
        with self.lock:
            def find(items, key):
                return next((x for x in items if x.get("id") == body.get(key)), None)

            def clean(key, limit=200):
                return str(body.get(key) or "").strip()[:limit]

            def money(key):
                try:
                    return round(float(str(body.get(key)).replace("£", "").replace(",", "")), 2)
                except (TypeError, ValueError):
                    return None

            if a == "list.add":
                if not clean("name"):
                    return "Give the list a name."
                s["lists"].append({"id": new_id(), "name": clean("name", 60), "items": []})
            elif a == "list.delete":
                s["lists"] = [l for l in s["lists"] if l["id"] != body.get("list")]
            elif a in ("item.add", "item.toggle", "item.delete", "item.clear"):
                lst = find(s["lists"], "list")
                if not lst:
                    return "That list has gone."
                if a == "item.add":
                    for line in clean("text", 2000).splitlines():
                        if line.strip():
                            lst["items"].append({"id": new_id(), "text": line.strip()[:200],
                                                 "done": False, "by": me, "at": now()})
                elif a == "item.toggle":
                    item = find(lst["items"], "item")
                    if item:
                        item["done"] = not item["done"]
                elif a == "item.delete":
                    lst["items"] = [i for i in lst["items"] if i["id"] != body.get("item")]
                else:
                    lst["items"] = [i for i in lst["items"] if not i["done"]]
            elif a == "task.add":
                if not clean("title"):
                    return "What's the task?"
                who = clean("for", 40) or me
                task = {"id": new_id(), "title": clean("title"), "for": who, "by": me,
                        "due": clean("due", 20), "done": False, "at": now(), "reminded": False}
                s["tasks"].append(task)
                if who != me:
                    targets = self.people() if who == "Everyone" else [who]
                    self.push([t for t in targets if t != me], f"Task from {me}",
                              task["title"] + (f" · due {task['due'].replace('T', ' ')}" if task["due"] else ""))
            elif a == "task.toggle":
                task = find(s["tasks"], "task")
                if task:
                    task["done"] = not task["done"]
                    task["done_by"], task["done_at"] = me, now()
                    if task["done"] and task["by"] != me:
                        self.push(task["by"], "Task done", f"{me} finished: {task['title']}")
            elif a == "task.delete":
                s["tasks"] = [t for t in s["tasks"] if t["id"] != body.get("task")]
            elif a == "baby.set":
                s["baby"]["name"] = clean("name", 40)
                s["baby"]["born"] = clean("born", 10)
            elif a == "baby.log":
                kind = clean("kind", 20)
                if kind not in ("feed", "nappy", "sleep", "wake", "weight", "note", "medicine", "bath"):
                    return "Unknown entry."
                s["baby"]["log"].append({"id": new_id(), "kind": kind, "detail": clean("detail"),
                                         "at": float(body.get("at") or now()), "by": me})
                s["baby"]["log"] = sorted(s["baby"]["log"], key=lambda e: e["at"])[-3000:]
            elif a == "baby.delete":
                s["baby"]["log"] = [e for e in s["baby"]["log"] if e["id"] != body.get("entry")]
            elif a == "milestone.add":
                if not clean("text"):
                    return "What happened?"
                s["baby"]["milestones"].append({"id": new_id(), "text": clean("text"),
                                                "date": clean("date", 10) or time.strftime("%Y-%m-%d")})
            elif a == "milestone.delete":
                s["baby"]["milestones"] = [m for m in s["baby"]["milestones"] if m["id"] != body.get("milestone")]
            elif a == "jab.toggle":
                jab = find(s["baby"]["jabs"], "jab")
                if jab:
                    jab["done"] = "" if jab["done"] else time.strftime("%Y-%m-%d")
            elif a == "jab.add":
                if clean("text"):
                    s["baby"]["jabs"].append({"id": new_id(), "text": clean("text", 60), "done": ""})
            elif a == "jab.delete":
                s["baby"]["jabs"] = [j for j in s["baby"]["jabs"] if j["id"] != body.get("jab")]
            elif a == "expense.add":
                amount = money("amount")
                if not amount or amount <= 0:
                    return "Enter an amount."
                paid = clean("paid_by", 40) or me
                split = clean("split", 10) or "equal"
                if split not in ("equal", "other", "own"):
                    return "Unknown split."
                s["money"]["expenses"].append({
                    "id": new_id(), "what": clean("what", 80) or "Expense", "amount": amount,
                    "paid_by": paid, "split": split, "category": clean("category", 30) or "Other",
                    "at": now(), "by": me})
            elif a == "expense.delete":
                s["money"]["expenses"] = [e for e in s["money"]["expenses"] if e["id"] != body.get("expense")]
            elif a == "settle":
                amount, payer, payee = money("amount"), clean("from", 40), clean("to", 40)
                if not amount or not payer or not payee:
                    return "Who paid whom, and how much?"
                s["money"]["expenses"].append({"id": new_id(), "what": f"{payer} paid {payee} back",
                                               "amount": amount, "paid_by": payer, "split": "settle",
                                               "to": payee, "category": "Settle up", "at": now(), "by": me})
            elif a == "bill.add":
                if not clean("name") or not clean("next", 10):
                    return "Name the bill and when it's next due."
                s["money"]["bills"].append({"id": new_id(), "name": clean("name", 60),
                                            "amount": money("amount") or 0, "next": clean("next", 10),
                                            "every": clean("every", 10) or "month", "reminded": ""})
            elif a == "bill.paid":
                bill = find(s["money"]["bills"], "bill")
                if bill:
                    bill["next"] = self.advance(bill["next"], bill.get("every", "month"))
                    bill["reminded"] = ""
            elif a == "bill.delete":
                s["money"]["bills"] = [b for b in s["money"]["bills"] if b["id"] != body.get("bill")]
            elif a == "budget.set":
                cat = clean("category", 30)
                if cat:
                    value = money("amount")
                    if value:
                        s["money"]["budgets"][cat] = value
                    else:
                        s["money"]["budgets"].pop(cat, None)
            elif a == "game.new":
                kind = clean("kind", 10)
                other = clean("with", 40)
                if kind not in ("connect4", "ttt") or not other or other == me:
                    return "Choose a game and who to play."
                cells = 42 if kind == "connect4" else 9
                game = {"id": new_id(), "kind": kind, "players": [me, other], "board": [""] * cells,
                        "turn": other, "winner": "", "at": now()}
                s["games"].insert(0, game)
                s["games"] = s["games"][:30]
                self.push(other, f"{me} started a game", f"{self.game_name(kind)}: your move")
            elif a == "game.move":
                game = find(s["games"], "game")
                error = self.move(game, me, body.get("cell"))
                if error:
                    return error
            elif a == "game.delete":
                s["games"] = [g for g in s["games"] if g["id"] != body.get("game")]
            else:
                return "Unknown action."
            self.changed()
        return None

    @staticmethod
    def advance(date, every):
        y, m, d = (int(x) for x in date.split("-"))
        if every == "year":
            y += 1
        elif every == "week":
            t = time.mktime((y, m, d, 12, 0, 0, 0, 0, -1)) + 7 * 86400
            return time.strftime("%Y-%m-%d", time.localtime(t))
        else:
            m += 1
            if m > 12:
                y, m = y + 1, 1
        import calendar
        d = min(d, calendar.monthrange(y, m)[1])
        return f"{y:04d}-{m:02d}-{d:02d}"

    @staticmethod
    def game_name(kind):
        return {"connect4": "Connect Four", "ttt": "Noughts and crosses"}.get(kind, kind)

    def move(self, game, me, cell):
        if not game:
            return "That game has gone."
        if game["winner"]:
            return "That game is over."
        if game["turn"] != me:
            return "It's not your turn."
        mark = "1" if game["players"][0] == me else "2"
        board = game["board"]
        try:
            cell = int(cell)
        except (TypeError, ValueError):
            return "Pick a square."
        if game["kind"] == "connect4":
            if not 0 <= cell < 7:
                return "Pick a column."
            spot = next((r * 7 + cell for r in range(5, -1, -1) if not board[r * 7 + cell]), None)
            if spot is None:
                return "That column is full."
        else:
            if not 0 <= cell < 9 or board[cell]:
                return "Pick an empty square."
            spot = cell
        board[spot] = mark
        game["last"] = spot
        other = game["players"][1] if mark == "1" else game["players"][0]
        winner = self.winner(game["kind"], board)
        game["at"] = now()
        if winner:
            game["winner"] = me if winner == mark else other
            self.push(other, self.game_name(game["kind"]), f"{me} won. Rematch?")
        elif all(board):
            game["winner"] = "draw"
            self.push(other, self.game_name(game["kind"]), "It's a draw.")
        else:
            game["turn"] = other
            self.push(other, self.game_name(game["kind"]), f"{me} moved. Your turn.")
        return None

    @staticmethod
    def winner(kind, b):
        if kind == "ttt":
            for x, y, z in ((0, 1, 2), (3, 4, 5), (6, 7, 8), (0, 3, 6), (1, 4, 7), (2, 5, 8), (0, 4, 8), (2, 4, 6)):
                if b[x] and b[x] == b[y] == b[z]:
                    return b[x]
            return ""
        for r in range(6):
            for c in range(7):
                v = b[r * 7 + c]
                if not v:
                    continue
                for dr, dc in ((0, 1), (1, 0), (1, 1), (1, -1)):
                    if all(0 <= r + dr * k < 6 and 0 <= c + dc * k < 7 and b[(r + dr * k) * 7 + c + dc * k] == v
                           for k in range(1, 4)):
                        return v
        return ""

    # ------------------------------------------------------------ summary for the Home tab

    def summary(self, device):
        me = device["name"]
        s = self.state
        today = time.strftime("%Y-%m-%d")
        mine = [t for t in s["tasks"] if not t["done"] and t["for"] in (me, "Everyone")]
        due_today = [t for t in mine if t.get("due", "")[:10] <= today and t.get("due")]
        feeds = [e for e in s["baby"]["log"] if e["kind"] == "feed"]
        nappies = [e for e in s["baby"]["log"] if e["kind"] == "nappy"]
        soon = [b for b in s["money"]["bills"] if b["next"] <= self.advance_days(7)]
        games = [g for g in s["games"] if not g["winner"] and g["turn"] == me]
        lines = []
        if mine:
            lines.append(f"✅ {len(mine)} task{'s' if len(mine) != 1 else ''} for you"
                         + (f" ({len(due_today)} due today)" if due_today else "")
                         + f": {mine[0]['title']}" + ("…" if len(mine) > 1 else ""))
        if feeds:
            last = feeds[-1]
            lines.append(f"🍼 Last feed {self.ago(last['at'])} ({last['by']})"
                         + (f" · nappy {self.ago(nappies[-1]['at'])}" if nappies else ""))
        balance = self.balances().get(me, 0)
        if abs(balance) >= 0.01:
            lines.append(f"💷 You {'are owed' if balance > 0 else 'owe'} £{abs(balance):.2f}")
        for bill in soon[:2]:
            lines.append(f"🧾 {bill['name']} due {bill['next']}" + (f" (£{bill['amount']:.2f})" if bill.get("amount") else ""))
        if games:
            lines.append(f"🎲 Your move in {len(games)} game{'s' if len(games) != 1 else ''}")
        shopping = next((l for l in s["lists"] if l["name"].lower() == "shopping"), None)
        if shopping:
            left = sum(1 for i in shopping["items"] if not i["done"])
            if left:
                lines.append(f"🛒 {left} thing{'s' if left != 1 else ''} on the shopping list")
        return lines

    @staticmethod
    def advance_days(days):
        return time.strftime("%Y-%m-%d", time.localtime(now() + days * 86400))

    @staticmethod
    def ago(at):
        mins = int((now() - at) // 60)
        if mins < 1:
            return "just now"
        if mins < 60:
            return f"{mins} min ago"
        if mins < 24 * 60:
            return f"{mins // 60} h {mins % 60} min ago"
        return f"{mins // 1440} days ago"

    def balances(self):
        """Positive: the person is owed money. Works for any number of people."""
        people = self.people() or []
        total = {p: 0.0 for p in people}
        for e in self.state["money"]["expenses"]:
            payer, amount = e["paid_by"], e["amount"]
            total.setdefault(payer, 0.0)
            if e["split"] == "settle":
                to = e.get("to", "")
                total[payer] += amount
                total[to] = total.get(to, 0.0) - amount
            elif e["split"] == "equal" and len(people) > 1:
                share = amount / len(people)
                for p in people:
                    total[p] = total.get(p, 0.0) - share
                total[payer] += amount
            elif e["split"] == "other" and len(people) > 1:
                others = [p for p in people if p != payer]
                for p in others:
                    total[p] = total.get(p, 0.0) - amount / len(others)
                total[payer] += amount
        return {p: round(v, 2) for p, v in total.items()}

    # ------------------------------------------------------------ reminders

    def reminders(self):
        while True:
            time.sleep(60)
            try:
                with self.lock:
                    stamp = time.strftime("%Y-%m-%dT%H:%M")
                    dirty = False
                    for task in self.state["tasks"]:
                        due = task.get("due", "")
                        if due and not task["done"] and not task.get("reminded"):
                            due_full = due if "T" in due else due + "T09:00"
                            if due_full <= stamp:
                                targets = self.people() if task["for"] == "Everyone" else [task["for"]]
                                self.push(targets, "Task due", task["title"])
                                task["reminded"] = True
                                dirty = True
                    soon = self.advance_days(3)
                    for bill in self.state["money"]["bills"]:
                        if bill["next"] <= soon and bill.get("reminded") != bill["next"]:
                            self.push(self.people(), "Bill coming up",
                                      f"{bill['name']} on {bill['next']}"
                                      + (f" · £{bill['amount']:.2f}" if bill.get("amount") else ""))
                            bill["reminded"] = bill["next"]
                            dirty = True
                    if dirty:
                        self.changed()
            except Exception as problem:
                log("reminder check failed:", problem)

    # ------------------------------------------------------------ pairing

    def pair(self, name):
        name = re.sub(r"[^A-Za-z0-9 '-]", "", name).strip()[:30]
        if not name:
            return None
        with self.lock:
            for token, device in list(self.state["devices"].items()):
                if device["name"].lower() == name.lower():
                    del self.state["devices"][token]
            token = secrets.token_urlsafe(24)
            used = {d["chat"] for d in self.state["devices"].values()}
            chat = next(CHAT_BASE - n for n in range(1, 900) if CHAT_BASE - n not in used)
            self.state["devices"][token] = {"name": name, "chat": chat, "paired": now()}
            self.changed()
        phone = getattr(self.bot, "phone", None)
        details = {"h": home_address(), "p": PORT, "t": token, "n": name}
        if phone is not None:
            details["s"], details["c"] = phone.state.get("server"), phone.state.get("topic")
        code = base64.urlsafe_b64encode(json.dumps(details, separators=(",", ":")).encode()).decode()
        return "AMN1-" + code.rstrip("=")


# ---------------------------------------------------------------- the web service

_screens = {"stamp": None, "page": None}


def screens():
    """The app's screens, from amaanah_web.py in the modules folder (re-read when it
    changes). The bot doesn't list its modules where others can find them, so the
    file is read directly."""
    loaded = sys.modules.get("centre_amaanah_web")
    if loaded is not None and getattr(loaded, "PAGE", None):
        return loaded.PAGE
    path = Path(__file__).with_name("amaanah_web.py")
    try:
        stamp = path.stat().st_mtime
    except OSError:
        return None
    if stamp != _screens["stamp"]:
        import importlib.util
        try:
            spec = importlib.util.spec_from_file_location("amaanah_web_page", path)
            module = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(module)
            _screens.update(stamp=stamp, page=module.PAGE)
        except Exception as problem:
            log("could not read amaanah_web.py:", problem)
            return None
    return _screens["page"]

def make_handler(app):
    class Handler(BaseHTTPRequestHandler):
        server_version = "Amaanah"

        def log_message(self, *args):
            pass

        def send(self, code, body, kind="application/json; charset=utf-8"):
            data = body if isinstance(body, bytes) else (
                body.encode() if isinstance(body, str) else json.dumps(body).encode())
            self.send_response(code)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)

        def who(self):
            query = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
            token = self.headers.get("X-Token") or (query.get("t") or [""])[0]
            return app.device_for(token), query

        def body(self):
            try:
                size = min(int(self.headers.get("Content-Length") or 0), 200_000)
                return json.loads(self.rfile.read(size) or b"{}")
            except (ValueError, TypeError):
                return {}

        def do_GET(self):
            path = urllib.parse.urlparse(self.path).path
            device, query = self.who()
            if path in ("/", "/app"):
                page = screens()
                if page is None:
                    return self.send(200, "<p style='font-family:sans-serif;padding:2em'>Send the bot "
                                          "amaanah_web.py, then /confirm.</p>", "text/html; charset=utf-8")
                return self.send(200, page, "text/html; charset=utf-8")
            if not device:
                return self.send(401, {"error": "This phone isn't paired. Send /amaanah pair NAME to the bot."})
            if path == "/api/hello":
                return self.send(200, {"name": device["name"], "people": app.people()})
            if path == "/api/data":
                with app.lock:
                    if query.get("v", [""])[0] == str(app.state["version"]):
                        return self.send(200, {"same": True})
                    data = {k: app.state[k] for k in ("lists", "tasks", "baby", "money", "games", "version")}
                    data["people"], data["me"], data["balances"] = app.people(), device["name"], app.balances()
                return self.send(200, data)
            if path == "/api/summary":
                return self.send(200, {"name": device["name"], "lines": app.summary(device),
                                       "house": app.status()})
            if path == "/api/status":
                return self.send(200, app.status())
            if path == "/api/links":
                return self.send(200, app.links())
            if path == "/api/feed":
                after = int((query.get("after") or ["0"])[0] or 0)
                return self.send(200, {"replies": app.replies_after(device["chat"], after)})
            if path.startswith("/api/file/"):
                file = app.files.get(path.rsplit("/", 1)[-1])
                if not file or not Path(file).is_file():
                    return self.send(404, {"error": "gone"})
                return self.send(200, Path(file).read_bytes(), "application/octet-stream")
            return self.send(404, {"error": "not found"})

        def do_POST(self):
            path = urllib.parse.urlparse(self.path).path
            device, _ = self.who()
            if not device:
                return self.send(401, {"error": "not paired"})
            body = self.body()
            if path == "/api/say":
                text = str(body.get("text", "")).strip()[:4000]
                if not text:
                    return self.send(400, {"error": "empty"})
                replies, start = app.say(device, text)
                if text.split()[0].lstrip("/").lower() in ("heating", "play", "loop", "stop", "scene"):
                    app.status(fresh=True)
                return self.send(200, {"replies": replies, "after": start})
            if path == "/api/act":
                error = app.act(device, body)
                if error:
                    return self.send(400, {"error": error})
                return self.send(200, {"ok": True, "version": app.state["version"]})
            return self.send(404, {"error": "not found"})

    return Handler


def register(bot):
    app = Amaanah(bot)
    bot.amaanah = app

    def serve():
        for attempt in range(30):
            try:
                server = ThreadingHTTPServer(("0.0.0.0", PORT), make_handler(app))
                server.daemon_threads = True
                log(f"ready on {home_address()}:{PORT}")
                server.serve_forever()
            except OSError as problem:
                log(f"could not open port {PORT} ({problem}); trying again")
                time.sleep(10)

    threading.Thread(target=serve, daemon=True).start()
    threading.Thread(target=app.reminders, daemon=True).start()

    @bot.command("amaanah", "The family app: /amaanah pair NAME, /amaanah unpair NAME", owner_only=True)
    def amaanah(msg, args):
        words = args.split()
        if words and words[0].lower() == "pair":
            name = " ".join(words[1:])
            code = app.pair(name) if name else None
            if not code:
                return msg.reply("Whose phone? e.g. /amaanah pair Sully")
            msg.reply(f"📱 Pairing code for {name.strip()}'s phone. In Amaanah, open More › "
                      "Pair with the command centre, and paste it.\n\n"
                      "The code is private: anyone with it can use the app at home. "
                      "To cancel it, /amaanah unpair " + name.strip())
            return msg.reply(code)
        if words and words[0].lower() == "unpair":
            name = " ".join(words[1:]).strip().lower()
            with app.lock:
                before = len(app.state["devices"])
                app.state["devices"] = {t: d for t, d in app.state["devices"].items()
                                        if d["name"].lower() != name}
                app.changed()
                gone = before - len(app.state["devices"])
            return msg.reply(f"Unpaired {gone} phone{'s' if gone != 1 else ''}." if gone else "No phone by that name.")
        people = ", ".join(app.people()) or "nobody yet"
        msg.reply(f"📱 Amaanah is at http://{home_address()}:{PORT} on the home Wi-Fi.\n"
                  f"Paired: {people}.\n\n/amaanah pair NAME gives a phone its pairing code.")
