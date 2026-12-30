"""Home for the private Fitness app: a backup of its entries and progress pictures.

What it does, simply:
  - Runs a small service on the home Wi-Fi (port 8847) for one phone only.
  - The Fitness app finds it by itself. The first time, the bot asks you here in
    Telegram, and nothing is shared until you tap /fitnessallow.
  - Everything sent over the Wi-Fi is encrypted with a key only the two phones have.
  - Keeps the entries in ~/.centre/fitness, with a dated copy for each of the last
    30 days it changed. Nothing goes to any cloud, the Control page or Amaanah.

Commands (owner only):
  /fitness           is it connected, and when did it last sync
  /fitnessallow      let the phone that is asking connect
  /fitness refuse    turn away the phone that is asking
  /fitness forget    disconnect the phone (the backup is kept)
"""
import gzip
import hashlib
import hmac
import json
import os
import re
import secrets
import shutil
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HOME = Path(os.environ.get("CENTRE_FITNESS_DIR", str(Path.home() / ".centre" / "fitness")))
PORT = int(os.environ.get("CENTRE_FITNESS_PORT", "8847"))
KEEP_COPIES = 30
MOST = 12_000_000                # bytes in one message
ASK_FOR = 15 * 60                # seconds a request to connect stays open
KINDS = re.compile(r"[a-z]{2,20}$")
PICTURE = re.compile(r"[a-z0-9]{4,24}$")
# The standard 2048-bit group (RFC 3526, group 14) for agreeing a key without sending it.
PRIME = int(
    "FFFFFFFFFFFFFFFFC90FDAA22168C234C4C6628B80DC1CD129024E088A67CC74020BBEA63B13"
    "9B22514A08798E3404DDEF9519B3CD3A431B302B0A6DF25F14374FE1356D6D51C245E485B576"
    "625E7EC6F44C42E9A637ED6B0BFF5CB6F406B7EDEE386BFB5A899FA5AE9F24117C4B1FE64928"
    "6651ECE45B3DC2007CB8A163BF0598DA48361C55D39A69163FA8FD24CF5F83655D23DCA3AD96"
    "1C62F356208552BB9ED529077096966D670C354E4ABC9804F1746C08CA18217C32905E462E36"
    "CE3BE39E772C180E86039B2783A2EC07A28FB5C55DF06F4C52C9DE2BCBF6955817183995497C"
    "EA956AE515D2261898FA051015728E5A8AACAA68FFFFFFFFFFFFFFFF", 16)


def log(*parts):
    print(time.strftime("%d %b %H:%M:%S"), "fitness:", *parts, flush=True)


# ---------------------------------------------------------------- encryption

def mac(key, *parts):
    h = hmac.new(key, digestmod=hashlib.sha256)
    for part in parts:
        h.update(part)
    return h.digest()


def stream(key, nonce, data):
    """Encrypts or decrypts: the data mixed with an endless keyed random stream."""
    blocks = b"".join(mac(key, nonce, i.to_bytes(8, "big")) for i in range((len(data) + 31) // 32))[:len(data)]
    return (int.from_bytes(data, "big") ^ int.from_bytes(blocks, "big")).to_bytes(len(data), "big")


def seal(key, way, context, data):
    """way is b"up" (phone to home) or b"down". The context stops a message being reused for something else."""
    nonce = secrets.token_bytes(16)
    hidden = stream(mac(key, b"hide", way), nonce, data)
    return nonce + hidden + mac(mac(key, b"sign", way), context, b"|", nonce, hidden)


def unseal(key, way, context, box):
    if len(box) < 48:
        raise ValueError("too short")
    nonce, hidden, sign = box[:16], box[16:-32], box[-32:]
    if not hmac.compare_digest(sign, mac(mac(key, b"sign", way), context, b"|", nonce, hidden)):
        raise ValueError("wrong key")
    return stream(mac(key, b"hide", way), nonce, hidden)


def agree(theirs, mine):
    if not 2 <= theirs <= PRIME - 2:
        raise ValueError("bad number")
    return hashlib.sha256(b"fitness" + pow(theirs, mine, PRIME).to_bytes(256, "big")).digest()


def check_number(key):
    """The four digits both screens show, so you know the right two phones are talking."""
    return f"{int.from_bytes(mac(key, b'check')[:4], 'big') % 10000:04d}"


# ---------------------------------------------------------------- the backup

class Fitness:
    def __init__(self, bot):
        self.bot = bot
        self.lock = threading.RLock()
        self.asking = None           # {"id", "name", "key", "at"}
        self.told = 0
        (HOME / "pictures").mkdir(parents=True, exist_ok=True)
        (HOME / "copies").mkdir(exist_ok=True)
        for folder in (HOME, HOME / "pictures", HOME / "copies"):
            os.chmod(folder, 0o700)
        self.link = self.read("link.json", {})
        self.data = self.read("data.json", {"rev": 0, "items": {}})

    def read(self, name, empty):
        path = HOME / name
        try:
            return json.loads(path.read_text())
        except FileNotFoundError:
            return empty
        except ValueError:
            shutil.copy(path, HOME / (name + ".damaged"))
            for copy in sorted((HOME / "copies").glob("data-*.json.gz"), reverse=True) if name == "data.json" else []:
                try:
                    log("data.json was damaged; using", copy.name)
                    return json.loads(gzip.decompress(copy.read_bytes()))
                except (OSError, ValueError):
                    continue
            return empty

    def write(self, name, value):
        spare = HOME / (name + ".new")
        with open(spare, "w") as f:
            os.chmod(spare, 0o600)
            json.dump(value, f, separators=(",", ":"))
            f.flush()
            os.fsync(f.fileno())
        os.replace(spare, HOME / name)

    def copy_today(self):
        """The state before today's first change, kept for 30 changed days."""
        source, target = HOME / "data.json", HOME / "copies" / f"data-{time.strftime('%Y-%m-%d')}.json.gz"
        if source.exists() and not target.exists():
            target.write_bytes(gzip.compress(source.read_bytes()))
            os.chmod(target, 0o600)
            for old in sorted((HOME / "copies").glob("data-*.json.gz"))[:-KEEP_COPIES]:
                old.unlink()

    # -- connecting

    def ask(self, wanted):
        theirs, name = int(str(wanted["number"]), 16), re.sub(r"[^\w .+-]", "", str(wanted.get("name", "")))[:40] or "A phone"
        with self.lock:
            if self.asking and not self.asking["ok"] and time.time() - self.asking["at"] < 20:
                return None          # one at a time, so nobody can flood your Telegram
            mine = secrets.randbits(512) | 1
            key = agree(theirs, mine)
            self.asking = {"id": secrets.token_hex(12), "name": name, "key": key.hex(), "at": time.time(), "ok": False}
            answer = {"id": self.asking["id"], "number": "%x" % pow(2, mine, PRIME)}
        self.tell(f"💪 The Fitness app on {name} wants to keep its backup here.\n\n"
                            f"If you've just asked for this and the app shows the number {check_number(key)}, "
                            "tap /fitnessallow\n\nIf not, ignore this message.")
        return answer

    def tell(self, text):
        """Straight to your Telegram chat. Not bot.tell_owner: that one is also copied to the family's phones."""
        try:
            self.bot.tg.send(self.bot.config["owner"], text)
        except Exception as problem:
            log("could not send a message:", problem)

    def private(self, msg):
        """Only your own Telegram chat. Amaanah's Control tab acts with your rights from any paired phone, so it is turned away."""
        if msg.chat == self.bot.config["owner"] and msg.user == self.bot.config["owner"]:
            return True
        msg.reply("This one only works in your own Telegram chat with the bot.")
        return False

    def waiting(self):
        a = self.asking
        return a if a and time.time() - a["at"] < ASK_FOR else None

    def allow(self):
        with self.lock:
            a = self.waiting()
            if not a or a["ok"]:
                return None
            a["ok"] = True
            self.link = {"name": a["name"], "key": a["key"], "since": time.time(), "last": 0}
            self.write("link.json", self.link)
            return a["name"]

    def answered(self, ident):
        a = self.waiting()
        if not a or a["id"] != ident:
            return "no"
        return "yes" if a["ok"] else "wait"

    # -- syncing: whichever side changed a record last wins

    def sync(self, head):
        since, sent, changed = int(head.get("since", 0)), set(), 0
        with self.lock:
            items = self.data["items"]
            for kind, ident, record in head.get("records", []):
                if not KINDS.match(str(kind)) or len(str(ident)) > 60 or not isinstance(record, dict):
                    continue
                box = items.setdefault(kind, {})
                old = box.get(ident)
                if old and old[1].get("t", 0) >= record.get("t", 0):
                    if old[1] == record:
                        sent.add((kind, ident))
                    continue
                if not changed:
                    self.copy_today()
                changed += 1
                self.data["rev"] += 1
                box[ident] = [self.data["rev"], record]
                sent.add((kind, ident))
                if kind == "pictures" and record.get("gone") and PICTURE.match(ident):
                    (HOME / "pictures" / f"{ident}.jpg").unlink(missing_ok=True)
            if changed:
                self.write("data.json", self.data)
            self.link["last"] = time.time()
            self.write("link.json", self.link)
            back = [[k, i, r] for k, box in items.items() for i, (rev, r) in box.items() if rev > since and (k, i) not in sent]
            return {"rev": self.data["rev"], "records": back, "pictures": sorted(p.stem for p in (HOME / "pictures").glob("*.jpg"))}

    def wanted(self, ident):
        entry = self.data["items"].get("pictures", {}).get(ident)
        return bool(PICTURE.match(ident) and entry and not entry[1].get("gone"))

    def work(self, op, head, body):
        """One request from the phone: returns (answer, bytes)."""
        if op == "sync":
            return self.sync(head), b""
        ident = str(head.get("id", ""))
        path = HOME / "pictures" / f"{ident}.jpg"
        if op == "put":
            if not self.wanted(ident) or not body.startswith(b"\xff\xd8"):
                return {"error": "not wanted"}, b""
            spare = path.with_suffix(".new")
            spare.write_bytes(body)
            os.chmod(spare, 0o600)
            os.replace(spare, path)
            return {"ok": True}, b""
        if op == "get":
            return ({"ok": True}, path.read_bytes()) if PICTURE.match(ident) and path.exists() else ({"error": "gone"}, b"")
        return {"error": "unknown"}, b""

    def about(self):
        a = self.waiting()
        lines = []
        if a and not a["ok"]:
            lines.append(f"📱 {a['name']} is asking to connect. The app should show {check_number(bytes.fromhex(a['key']))}. Tap /fitnessallow to let it in, or send /fitness refuse.")
        if self.link.get("key"):
            last = self.link.get("last")
            when = time.strftime("%a %d %b at %H:%M", time.localtime(last)) if last else "not yet"
            pictures = list((HOME / "pictures").glob("*.jpg"))
            count = sum(1 for box in self.data["items"].values() for _, r in box.values() if not r.get("gone"))
            lines.append(f"💪 Connected to {self.link['name']}.\nLast sync: {when}.\nKept here: {count} entries and {len(pictures)} pictures.")
        elif not lines:
            lines.append("💪 No phone is connected yet. In the Fitness app, open Health and tap Connect.")
        return "\n\n".join(lines)


# ---------------------------------------------------------------- the service

def make_handler(app):
    class Handler(BaseHTTPRequestHandler):
        server_version, sys_version = "Fitness", ""
        timeout = 60

        def log_message(self, *args):
            pass

        def send(self, code, data):
            if not isinstance(data, bytes):
                data = json.dumps(data).encode()
            self.send_response(code)
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):
            self.send(200, b"fitness-home 1") if self.path == "/who" else self.send(404, {})

        def do_POST(self):
            try:
                size = int(self.headers.get("Content-Length") or 0)
                if not 0 < size <= MOST:
                    return self.send(413, {})
                body = self.rfile.read(size)
                if len(body) != size:
                    return self.send(400, {})
                if self.path == "/ask":
                    answer = app.ask(json.loads(body)) if size < 4000 else None
                    return self.send(200, answer) if answer else self.send(429, {})
                if self.path == "/asked":
                    return self.send(200, {"state": app.answered(str(json.loads(body).get("id", "")))})
                op = self.path.removeprefix("/box/")
                key = bytes.fromhex(app.link.get("key", ""))
                if op == self.path or not key:
                    return self.send(403, {})
                try:
                    plain = unseal(key, b"up", op.encode(), body)
                except ValueError:
                    return self.send(403, {})
                head, _, rest = plain.partition(b"\n")
                answer, data = app.work(op, json.loads(head), rest)
                self.send(200, seal(key, b"down", op.encode() + body[:16], json.dumps(answer, separators=(",", ":")).encode() + b"\n" + data))
            except (ValueError, KeyError, TypeError):
                self.send(400, {})
            except OSError as problem:
                log("request failed:", problem)

    return Handler


def register(bot):
    app = Fitness(bot)
    bot.fitness = app

    def serve():
        for _ in range(60):
            try:
                server = ThreadingHTTPServer(("0.0.0.0", PORT), make_handler(app))
                server.daemon_threads = True
                log("ready on port", PORT)
                return server.serve_forever()
            except OSError as problem:
                log(f"could not open port {PORT} ({problem}); trying again")
                time.sleep(10)

    threading.Thread(target=serve, daemon=True).start()

    @bot.command("fitness", "Your private Fitness app's backup", owner_only=True)
    def fitness(msg, args):
        if not app.private(msg):
            return
        word = args.strip().lower()
        if word == "refuse":
            with app.lock:
                app.asking = None
            return msg.reply("Turned away.")
        if word == "forget":
            with app.lock:
                app.link = {}
                app.write("link.json", {})
            return msg.reply("Disconnected. The backup is still here, and comes back when you connect a phone again.")
        msg.reply(app.about())

    @bot.command("fitnessallow", "Let the Fitness app connect", owner_only=True)
    def fitnessallow(msg, _):
        if not app.private(msg):
            return
        name = app.allow()
        msg.reply(f"✅ {name} is connected. It will sync by itself whenever it's on the home Wi-Fi." if name
                  else "Nothing is asking to connect right now. In the Fitness app, open Health and tap Connect.")
