"""Wrap app.html into amaanah_web.py, the module the bot installs."""
from pathlib import Path
here = Path(__file__).parent
html = (here / "app.html").read_text()
assert "'''" not in html
(here.parent / "amaanah_web.py").write_text(
    '"""The screens of the Amaanah family app (Control, Family, Watch), served to the\n'
    'app by amaanah.py over the home Wi-Fi. Install alongside amaanah.py."""\n\n'
    "PAGE = r'''" + html + "'''\n\n\n"
    "def register(bot):\n    \"\"\"Nothing to start: amaanah.py serves PAGE.\"\"\"\n")
print("built", len(html))
