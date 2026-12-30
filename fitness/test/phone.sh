#!/usr/bin/env bash
# Tries the app on a virtual phone. Pictures and the saved file go into shots/.
set -e
P=uk.sully.fitness; mkdir -p shots
snap(){ sleep "${2:-4}"; adb exec-out screencap -p > "shots/$1.png"; }
saved(){ adb shell run-as $P cat files/fitness.json; }
adb install -r fitness/build/outputs/apk/debug/fitness-debug.apk
adb logcat -c
adb shell am start -W -n $P/.MainActivity; snap 1-first 15
saved | grep -q '"push"'
adb shell am start -W -n $P/.WidgetPreview; snap 2-widget-blank
adb shell am broadcast -n $P/.Widget -a $P.MARK --es v good
sleep 2; saved | grep -q '"s":"good"'
adb shell am start -W -n $P/.WidgetPreview -f 0x14008000; snap 3-widget-good
adb shell am start -W -n $P/.MainActivity; snap 4-marked 6
adb shell am force-stop $P
adb shell cmd uimode night yes
adb shell am start -W -n $P/.MainActivity; snap 5-reopened-dark 10
adb shell am start -W -n $P/.WidgetPreview -f 0x14008000; snap 6-widget-dark
saved > shots/saved.json
adb shell am start -W -n $P/.ReadTest
for i in $(seq 1 40); do sleep 2; adb shell run-as $P cat files/read.json > shots/read.json 2>/dev/null && [ -s shots/read.json ] && grep -q refused shots/read.json && break; done
node fitness/test/read.check.js shots/read.json || BAD=1
python3 fitness/test/home_run.py > shots/home.txt 2>&1 & HOMEPID=$!
adb shell am start -W -n $P/.HomeTest -f 0x14008000
for i in $(seq 1 60); do sleep 2; adb shell run-as $P cat cache/home.json > shots/home.json 2>/dev/null && grep -q end shots/home.json && break; done
if grep -q '"ok":true' shots/home.json; then echo "::notice::home sync $(cat shots/home.json)"; else echo "::error::home sync $(cat shots/home.json | cut -c1-600) $(tail -3 shots/home.txt | tr '\n' ' ')"; BAD=1; fi
kill $HOMEPID || true
adb shell pm grant $P android.permission.CAMERA
for mode in code label watch picture; do adb shell am start -W -n $P/.ScanActivity --es mode $mode -f 0x14008000; snap 7-camera-$mode 6; adb shell uiautomator dump /sdcard/ui.xml >/dev/null; echo "::notice::camera $mode shows: $(adb shell cat /sdcard/ui.xml | grep -o 'text="[^"]*"' | tr '\n' ' ')"; done
adb logcat -d > shots/log.txt
if grep -E "FATAL EXCEPTION|Uncaught .*Error" shots/log.txt; then echo "::error::$(grep -A6 'FATAL EXCEPTION' shots/log.txt | cut -c1-300 | tr '\n' ' ')"; exit 1; fi
[ -z "$BAD" ] && echo "::notice::Phone test passed"
