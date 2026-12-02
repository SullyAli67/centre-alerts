"""Updates for the command centre's modules, straight from GitHub.

What it does, simply:
  - A few times a day it looks at github.com/SullyAli67/centre-alerts (the folder
    command-centre) and compares each module there with the copy installed here.
  - If any have changed, it messages you once: "Updates ready: …".
  - /update installs them: it downloads each one, checks it is valid Python,
    keeps the old copy as NAME.py.previous, and restarts the bot.
    Nothing changes until you send /update.

Commands (owner):
  /update            install the changed modules (only ones you already have)
  /update check      check GitHub now
  /update all        also install modules you don't have yet
  /update undo       put back the previous copies and restart
"""
import hashlib
import json
import threading
import time
import urllib.request
from pathlib import Path

REPO = "SullyAli67/centre-alerts"
FOLDER = "command-centre"
LISTING = f"https://api.github.com/repos/{REPO}/contents/{FOLDER}?ref=main"
MODULES = Path(__file__).resolve().parent
EVERY = 6 * 3600
HEADERS = {"User-Agent": "centre-updater", "Accept": "application/vnd.github+json"}


def log(*parts):
    print(time.strftime("%d %b %H:%M:%S"), "updater:", *parts, flush=True)


def git_hash(data):
    """The fingerprint GitHub gives every file, so we can compare without downloading."""
    return hashlib.sha1(b"blob %d\0" % len(data) + data).hexdigest()


def fetch(url, timeout=30):
    with urllib.request.urlopen(urllib.request.Request(url, headers=HEADERS), timeout=timeout) as reply:
        return reply.read()


class Updater:
    def __init__(self, bot):
        self.bot = bot
        self.lock = threading.Lock()
        self.told = set()

    def remote(self):
        """{name: (fingerprint, download address)} for the modules on GitHub."""
        listing = json.loads(fetch(LISTING))
        return {f["name"]: (f["sha"], f["download_url"]) for f in listing
                if f.get("type") == "file" and f["name"].endswith(".py")}

    def changes(self):
        """(changed modules you have, new modules you don't have)."""
        remote = self.remote()
        changed, new = [], []
        for name, (sha, _) in sorted(remote.items()):
            local = MODULES / name
            if not local.exists():
                new.append(name)
            elif git_hash(local.read_bytes()) != sha:
                changed.append(name)
        return changed, new, remote

    def watch(self):
        time.sleep(120)
        while True:
            try:
                changed, new, _ = self.changes()
                fresh = [n for n in changed if n not in self.told]
                if fresh:
                    self.told.update(fresh)
                    self.bot.tell_owner("⬆️ Updates ready for the command centre: " + ", ".join(changed)
                                        + ".\nSend /update to install them (the bot restarts).")
            except Exception as problem:
                log("check failed:", problem)
            time.sleep(EVERY)

    def install(self, msg, include_new=False):
        if not self.lock.acquire(blocking=False):
            return msg.reply("Already updating.")
        try:
            try:
                changed, new, remote = self.changes()
            except Exception as problem:
                return msg.reply(f"Couldn't reach GitHub: {problem}")
            names = changed + (new if include_new else [])
            if not names:
                extra = f"\nNot installed yet: {', '.join(new)} (/update all adds them)." if new else ""
                return msg.reply("✅ Everything is up to date." + extra)
            fetched = {}
            for name in names:
                try:
                    data = fetch(remote[name][1], timeout=60)
                    if git_hash(data) != remote[name][0]:
                        return msg.reply(f"{name} didn't download properly. Nothing was changed.")
                    compile(data, name, "exec")
                    fetched[name] = data
                except SyntaxError as problem:
                    return msg.reply(f"{name} isn't valid Python ({problem}). Nothing was changed.")
                except Exception as problem:
                    return msg.reply(f"Couldn't download {name}: {problem}. Nothing was changed.")
            for name, data in fetched.items():
                target = MODULES / name
                if target.exists():
                    (MODULES / (name + ".previous")).write_bytes(target.read_bytes())
                spare = MODULES / (name + ".new")
                spare.write_bytes(data)
                spare.replace(target)
            self.told.clear()
            msg.reply("⬆️ Installed: " + ", ".join(fetched) + ".\nRestarting…  (/update undo puts the old ones back)")
            log("installed", ", ".join(fetched))
            restart(self.bot, msg)
        finally:
            self.lock.release()

    def undo(self, msg):
        olds = sorted(MODULES.glob("*.py.previous"))
        if not olds:
            return msg.reply("There are no previous copies to put back.")
        for old in olds:
            target = MODULES / old.name[:-len(".previous")]
            target.write_bytes(old.read_bytes())
        msg.reply("↩️ Put back: " + ", ".join(o.name[:-len(".previous")] for o in olds) + ". Restarting…")
        restart(self.bot, msg)


def restart(bot, msg):
    stop = getattr(bot, "exit_for_restart", None)
    if callable(stop):
        stop(msg)
    else:
        msg.reply("Restart the bot to finish (/restart).")


def register(bot):
    updater = Updater(bot)
    bot.updater = updater
    threading.Thread(target=updater.watch, daemon=True).start()

    @bot.command("update", "Install the command centre's module updates from GitHub", owner_only=True)
    def update(msg, args):
        word = args.strip().lower()
        if word == "check":
            try:
                changed, new, _ = updater.changes()
            except Exception as problem:
                return msg.reply(f"Couldn't reach GitHub: {problem}")
            text = ("⬆️ Updates ready: " + ", ".join(changed) + ". Send /update to install."
                    if changed else "✅ Everything is up to date.")
            if new:
                text += f"\nNot installed yet: {', '.join(new)} (/update all adds them)."
            return msg.reply(text)
        if word == "undo":
            return updater.undo(msg)
        msg.reply("Checking GitHub…")
        updater.install(msg, include_new=(word == "all"))
