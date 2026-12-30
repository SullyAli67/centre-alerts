"""Runs the S9+ module with a stand-in bot and checks it from outside, like the phone does."""
import importlib.util, json, os, secrets, sys, tempfile, time, urllib.request, urllib.error
from pathlib import Path
tmp = tempfile.mkdtemp(); os.environ["CENTRE_FITNESS_DIR"] = tmp; os.environ["CENTRE_FITNESS_PORT"] = "18847"
spec = importlib.util.spec_from_file_location("centre_fitness", Path(__file__).parents[2] / "command-centre" / "fitness.py"); F = importlib.util.module_from_spec(spec); spec.loader.exec_module(F)
class Msg:
    said = []; user = 7
    def __init__(s, chat=7): s.chat = chat
    def reply(s, t): Msg.said.append(t)
class Bot:
    def __init__(s): s.commands = {}; s.owner = []; s.tg = s; s.config = {"owner": 7}
    def send(s, chat, t): assert chat == 7; s.owner.append(t)
    def command(s, n, h, owner_only=False):
        def w(f): s.commands[n] = (f, h, owner_only); return f
        return w
    def tell_owner(s, t): raise AssertionError('that is copied to the family')
bot = Bot(); F.register(bot); time.sleep(0.5)
def http(path, data=None):
    try: r = urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:18847" + path, data=data)); return r.status, r.read()
    except urllib.error.HTTPError as e: return e.code, e.read()
def run(cmd, args=""): Msg.said.clear(); bot.commands[cmd][0](Msg(), args); return Msg.said[-1]
def link():
    if bot.fitness.asking: bot.fitness.asking["at"] -= 30
    mine = secrets.randbits(512) | 1; code, a = http("/ask", json.dumps({"number": "%x" % pow(2, mine, F.PRIME), "name": "Fold <7>"}).encode()); assert code == 200, code
    a = json.loads(a); return a["id"], F.agree(int(a["number"], 16), mine)
def box(key, op, head, body=b""):
    b = F.seal(key, b"up", op.encode(), json.dumps(head).encode() + b"\n" + body); code, r = http("/box/" + op, b)
    if code != 200: return code, None, None
    h, _, rest = F.unseal(key, b"down", op.encode() + b[:16], r).partition(b"\n"); return code, json.loads(h), rest
state = lambda i: json.loads(http("/asked", json.dumps({"id": i}).encode())[1])["state"]
assert all(c[2] for c in bot.commands.values()), "owner only"
assert http("/who")[1] == b"fitness-home 1"
ident, key = link()
assert F.check_number(key) in bot.owner[-1] and "Fold 7" in bot.owner[-1]
assert http("/ask", b'{"number":"5"}')[0] == 429, "flood"
assert state(ident) == "wait" and box(key, "sync", {})[0] == 403, "nothing before you allow it"
for cmd in ("fitness", "fitnessallow"): Msg.said.clear(); bot.commands[cmd][0](Msg(-770000001), ""); assert "own Telegram" in Msg.said[-1]
assert state(ident) == "wait", "Amaanah cannot approve"
assert "connected" in run("fitnessallow") and state(ident) == "yes" and "Nothing is asking" in run("fitnessallow")
assert http("/ask", json.dumps({"number": "%x" % pow(2, 99**50, F.PRIME)}).encode())[0] == 200, "a new request straight after an approved one"
assert box(key, "sync", {})[0] == 200, "the connected phone keeps working meanwhile"
c, h, _ = box(key, "sync", {"since": 0, "records": [["days", "2026-12-30", {"s": "good", "t": 100}], ["pictures", "pabc1", {"date": "x", "t": 100}], ["../x", "a", {"t": 1}]]})
assert h["records"] == [] and h["rev"] == 2, h
assert box(key, "sync", {"since": 0})[1]["records"] == [["days", "2026-12-30", {"s": "good", "t": 100}], ["pictures", "pabc1", {"date": "x", "t": 100}]]
assert box(key, "sync", {"since": 2, "records": [["days", "2026-12-30", {"s": "off", "t": 50}]]})[1] ["records"] == [] and bot.fitness.data["items"]["days"]["2026-12-30"][1]["s"] == "good", "older never wins"
pic = b"\xff\xd8" + os.urandom(600_000); t = time.time()
assert box(key, "put", {"id": "pabc1"}, pic)[1] == {"ok": True} and box(key, "get", {"id": "pabc1"})[2] == pic; print("a 600 KB picture both ways: %.2fs" % (time.time() - t))
assert "error" in box(key, "put", {"id": "zzzz9"}, pic)[1] and "error" in box(key, "get", {"id": "../../link"})[1] and "error" in box(key, "put", {"id": "pabc1"}, b"MZ")[1]
assert box(secrets.token_bytes(32), "sync", {})[0] == 403, "wrong key"
good = F.seal(key, b"up", b"get", b'{"id":"pabc1"}\n'); assert http("/box/put", good)[0] == 403, "message used for something else"
bad = bytearray(good); bad[20] ^= 1; assert http("/box/get", bytes(bad))[0] == 403, "altered"
box(key, "sync", {"since": 2, "records": [["pictures", "pabc1", {"gone": True, "t": 200}]]}); assert not list(Path(tmp, "pictures").glob("*.jpg")), "deleting deletes here too"
assert "error" in box(key, "put", {"id": "pabc1"}, pic)[1]
assert b"good" not in http("/box/sync", F.seal(key, b"up", b"sync", b'{"since":0}\n'))[1], "answers are encrypted"
again = F.Fitness(bot); assert again.data == bot.fitness.data and again.link["key"] == key.hex(), "survives a restart"
Path(tmp, "copies", "data-2026-01-01.json.gz").write_bytes(__import__("gzip").compress(Path(tmp, "data.json").read_bytes())); Path(tmp, "data.json").write_text("{broken"); assert F.Fitness(bot).data["items"]["days"], "damaged file falls back"
assert oct(Path(tmp, "link.json").stat().st_mode)[-3:] == "600"
print(run("fitness").replace("\n", " ")); run("fitness", "forget"); assert box(key, "sync", {})[0] == 403; i2, k2 = link(); run("fitness", "refuse"); assert state(i2) == "no"
print("home side: all passed")
