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
adb logcat -d > shots/log.txt
if grep -E "FATAL EXCEPTION|Uncaught .*Error" shots/log.txt; then echo "The app crashed or a screen failed"; exit 1; fi
echo "Phone test passed"
