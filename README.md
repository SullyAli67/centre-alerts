# Amaanah (formerly Centre Alerts)

A small Android app that receives prayer-time alerts and other messages from a
home command centre (a Telegram bot running on a spare phone).

- **Home mode** plays the full adhan through the alarm channel, so it plays even on silent.
  To stop it quickly: press either volume button, turn the phone face down, or tap its
  pop-up notification. During a busy meeting on your calendar it shows a notification instead
  of playing out loud (switch under More › Send to this phone).
- **Out mode** shows a notification with a Play button.
- **Silent mode** shows messages quietly.
- **Auto** switches between Home and Out depending on whether the phone is on the home Wi-Fi.

Messages travel through [ntfy](https://ntfy.sh), an open-source push relay. The command
centre side is `command-centre/phone.py`.

Each push to `main` builds the app on GitHub and publishes it under **Releases**.
