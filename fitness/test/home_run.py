"""The real S9+ module with a stand-in bot that approves the first phone to ask, for the virtual phone test."""
import importlib.util, os, tempfile, time
from pathlib import Path
os.environ["CENTRE_FITNESS_DIR"] = tempfile.mkdtemp()
s = importlib.util.spec_from_file_location("f", Path(__file__).parents[2] / "command-centre" / "fitness.py"); F = importlib.util.module_from_spec(s); s.loader.exec_module(F)
class Bot:
    config = {"owner": 1}; commands = {}
    class tg: send = staticmethod(lambda c, t: print(t, flush=True))
    def command(self, n, h, owner_only=False): return lambda f: f
b = Bot(); F.register(b)
while True:
    time.sleep(1)
    if b.fitness.asking and time.time() - b.fitness.asking["at"] > 4 and not b.fitness.asking["ok"]: print("allowed", b.fitness.allow(), flush=True)
