package uk.sully.centre

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.OpenableColumns
import android.provider.Settings as AndroidSettings
import android.widget.Button
import android.widget.EditText
import android.widget.RadioGroup
import android.widget.SeekBar
import android.widget.Switch
import android.widget.TextView
import android.widget.Toast
import java.io.File

class MainActivity : Activity() {
    private lateinit var s: Settings
    private lateinit var home: HomeScreen
    private lateinit var webTabs: Map<String, WebScreen>
    private var tab = "home"
    private val tabList = listOf(
        Triple("home", "🏠", "Home"), Triple("control", "🎛️", "Control"),
        Triple("family", "👨‍👩‍👧", "Family"), Triple("watch", "🎬", "Watch"), Triple("more", "⚙️", "More"),
    )

    private fun buildTabs() {
        val bar = v<android.widget.LinearLayout>(R.id.tabs)
        bar.removeAllViews()
        for ((key, icon, label) in tabList) {
            val chosen = key == tab
            bar.addView(TextView(this).apply {
                text = "$icon\n$label"
                textSize = 12f
                gravity = android.view.Gravity.CENTER
                setTextColor(Ui.color(this@MainActivity, if (chosen) R.color.green else R.color.muted))
                if (chosen) setTypeface(typeface, android.graphics.Typeface.BOLD)
                setPadding(0, Ui.dp(this@MainActivity, 4), 0, Ui.dp(this@MainActivity, 4))
                layoutParams = android.widget.LinearLayout.LayoutParams(0, -2, 1f)
                setOnClickListener {
                    if (key == tab) webTabs[key]?.reload()     // tap the open tab again to refresh it
                    showTab(key)
                }
            })
        }
    }

    private fun showTab(key: String) {
        tab = key
        mapOf("home" to R.id.pageHome, "control" to R.id.pageControl, "family" to R.id.pageFamily,
            "watch" to R.id.pageWatch, "more" to R.id.pageMore).forEach { (k, id) ->
            findViewById<android.view.View>(id).visibility = if (k == key) android.view.View.VISIBLE else android.view.View.GONE
        }
        buildTabs()
        webTabs[key]?.show()
        refresh()
    }

    @Deprecated("Handles the back button on all Android versions this app supports")
    override fun onBackPressed() {
        if (webTabs[tab]?.back() == true) return
        if (tab != "home") return showTab("home")
        @Suppress("DEPRECATION")
        super.onBackPressed()
    }

    override fun onRequestPermissionsResult(code: Int, permissions: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(code, permissions, results)
        if (code == 30) home.refresh(force = true)
    }
    private val ticker = Handler(Looper.getMainLooper())
    private val tick = object : Runnable {
        override fun run() {
            refresh()
            ticker.postDelayed(this, 3_000)
        }
    }

    private val modeIds = mapOf(
        "auto" to R.id.modeAuto, "home" to R.id.modeHome,
        "out" to R.id.modeOut, "silent" to R.id.modeSilent,
    )

    private fun <T : android.view.View> v(id: Int): T = findViewById(id)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_shell)
        padForSystemBars(findViewById(R.id.shell))
        layoutInflater.inflate(R.layout.activity_main, findViewById(R.id.pageMore), true)
        home = HomeScreen(this)
        v<android.widget.FrameLayout>(R.id.pageHome).addView(home.view)
        webTabs = mapOf(
            "control" to WebScreen(this, "control", v(R.id.pageControl)),
            "family" to WebScreen(this, "family", v(R.id.pageFamily)),
            "watch" to WebScreen(this, "watch", v(R.id.pageWatch)),
        )
        home.onOpen = { key -> showTab(key) }
        buildTabs()

        // Pairing with the command centre
        v<Button>(R.id.pair).setOnClickListener {
            val name = Hub.pair(this, v<EditText>(R.id.pairCode).text.toString())
            if (name == null) {
                toast("That code didn't work. Send /amaanah pair YOUR-NAME to the bot and copy the whole code.")
            } else {
                v<EditText>(R.id.pairCode).setText("")
                v<EditText>(R.id.topicEdit).setText(s.topic)
                v<EditText>(R.id.serverEdit).setText(s.server)
                webTabs.values.forEach { it.reload() }
                ListenerService.start(this, ListenerService.RECONNECT)
                toast("Paired as $name.")
                home.refresh(force = true)
        Updater.checkSoon(this)
                refresh()
            }
        }
        Schedule.arm(this)
        s = Settings(this)
        Notifier.setup(this)

        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
        }

        v<Button>(R.id.qibla).setOnClickListener {
            startActivity(Intent(this, QiblaMapActivity::class.java))
        }

        // Mode
        val group = v<RadioGroup>(R.id.modeGroup)
        group.check(modeIds[s.mode] ?: R.id.modeAuto)
        group.setOnCheckedChangeListener { _, id ->
            s.mode = modeIds.entries.firstOrNull { it.value == id }?.key ?: "auto"
            Notifier.updateService(this)
            refresh()
        }
        v<Button>(R.id.setHome).setOnClickListener {
            val print = HomeNet.fingerprint(this)
            if (print == null) {
                toast("Connect to your home Wi-Fi first.")
            } else {
                s.homeNet = print
                toast("Saved. This Wi-Fi now counts as home.")
                Notifier.updateService(this)
                refresh()
            }
        }

        // Sounds
        v<Button>(R.id.pickAdhan).setOnClickListener { pick(PICK_ADHAN) }
        v<Button>(R.id.pickFajr).setOnClickListener { pick(PICK_FAJR) }
        val bar = v<SeekBar>(R.id.volumeBar)
        bar.progress = s.volume
        bar.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(b: SeekBar, value: Int, fromUser: Boolean) {
                if (fromUser) { s.volume = value; refresh() }
            }
            override fun onStartTrackingTouch(b: SeekBar) {}
            override fun onStopTrackingTouch(b: SeekBar) {}
        })
        v<Button>(R.id.testAdhan).setOnClickListener {
            val problem = AdhanPlayer.play(this, null)
            if (problem != null) toast(problem)
        }
        v<Button>(R.id.stop).setOnClickListener { AdhanPlayer.stop(this) }
        v<Button>(R.id.outSound).setOnClickListener {
            startActivity(Intent(AndroidSettings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
                .putExtra(AndroidSettings.EXTRA_APP_PACKAGE, packageName)
                .putExtra(AndroidSettings.EXTRA_CHANNEL_ID, Notifier.ADHAN))
        }

        // What to receive
        fun switch(id: Int, value: Boolean, save: (Boolean) -> Unit) {
            val sw = v<Switch>(id)
            sw.isChecked = value
            sw.setOnCheckedChangeListener { _, on -> save(on) }
        }
        switch(R.id.adhanSwitch, s.adhanOn) { s.adhanOn = it }
        switch(R.id.meetingSwitch, s.quietInMeetings) { on ->
            s.quietInMeetings = on
            if (on && checkSelfPermission(Manifest.permission.READ_CALENDAR) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(arrayOf(Manifest.permission.READ_CALENDAR), 31)
            }
        }
        switch(R.id.recitationSwitch, s.recitationOn) { s.recitationOn = it }
        switch(R.id.alertsSwitch, s.alertsOn) { s.alertsOn = it }
        v<Button>(R.id.testNotif).setOnClickListener {
            Notifier.adhanOut(this, null, "Test", "This is how the adhan looks in Out mode. Tap Play to hear it.")
        }

        // Connection
        val topic = v<EditText>(R.id.topicEdit)
        val server = v<EditText>(R.id.serverEdit)
        topic.setText(s.topic)
        server.setText(s.server)
        v<Button>(R.id.save).setOnClickListener {
            val t = topic.text.toString().trim()
            if (t.isNotEmpty() && !Regex("[-_A-Za-z0-9]{1,64}").matches(t)) {
                return@setOnClickListener toast("A topic is letters, numbers, - and _ only.")
            }
            if (t != s.topic) s.lastId = null
            s.topic = t
            s.server = server.text.toString().ifBlank { "https://ntfy.sh" }
            ListenerService.start(this, ListenerService.RECONNECT)
            toast("Saved. Connecting…")
        }

        // Updates
        v<Button>(R.id.checkUpdate).setOnClickListener {
            Updater.checkSoon(this, force = true)
            toast("Checking for a new version…")
        }
        v<Button>(R.id.allowInstall).setOnClickListener {
            try {
                startActivity(Intent(AndroidSettings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName")))
            } catch (_: Exception) { toast("Open Settings › Apps › Amaanah › Install unknown apps.") }
        }

        // Battery
        v<Button>(R.id.battery).setOnClickListener {
            try {
                startActivity(Intent(AndroidSettings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                    Uri.parse("package:$packageName")))
            } catch (_: Exception) {
                startActivity(Intent(AndroidSettings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
            }
        }

        ListenerService.start(this)
    }

    override fun onResume() {
        super.onResume()
        home.refresh(force = true)
        ticker.post(tick)
    }

    override fun onPause() {
        ticker.removeCallbacks(tick)
        super.onPause()
    }

    private fun refresh() {
        home.refresh()
        // Keep the More tab's mode buttons in step with the Home tab's.
        val group = v<RadioGroup>(R.id.modeGroup)
        val want = modeIds[s.mode] ?: R.id.modeAuto
        if (group.checkedRadioButtonId != want) group.check(want)
        val mode = Modes.effective(this)
        val doing = when (mode) {
            "home" -> "the adhan plays in full"
            "out" -> "you get a notification"
            else -> "messages arrive silently"
        }
        val next = Schedule.describeNext(this)?.let { "\nNext adhan on this phone: $it" }
            ?: "\nWaiting for prayer times from the command centre."
        v<TextView>(R.id.statusText).text = "${s.status} · ${Modes.describe(this)}: $doing.$next"

        v<TextView>(R.id.homeText).text = when {
            s.homeNet == null -> "Home Wi-Fi not set yet. At home, tap the button below."
            HomeNet.atHome(this) -> "You're on your home Wi-Fi now."
            else -> "You're not on your home Wi-Fi now."
        }

        v<TextView>(R.id.adhanText).text = "Adhan: " + (s.adhanName ?: "none chosen yet")
        v<TextView>(R.id.fajrText).text = "Fajr: " + (s.fajrName ?: "uses the adhan above")
        v<TextView>(R.id.volumeText).text = "Volume: ${s.volume}% (plays even on silent)"

        v<TextView>(R.id.seenText).text = if (s.lastSeen == 0L) {
            "No check-in from the command centre yet."
        } else {
            val mins = (System.currentTimeMillis() - s.lastSeen) / 60_000
            "Command centre last checked in " + when {
                mins < 1 -> "just now."
                mins < 120 -> "$mins min ago."
                else -> "${mins / 60} hours ago."
            }
        }

        val ok = getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(packageName)
        v<TextView>(R.id.batteryText).text = if (ok) {
            "✓ Allowed to run in the background. Also check Settings › Battery › Background usage limits, and add Amaanah to “Never sleeping apps”."
        } else {
            "Samsung may put the app to sleep, and then the adhan arrives late or not at all. Tap below and choose Allow."
        }

        v<TextView>(R.id.logText).text = s.log.joinToString("\n").ifBlank { "Nothing yet." }
        val canInstall = packageManager.canRequestPackageInstalls()
        v<TextView>(R.id.updateText).text = "Version 1.0.${Updater.installed(this)}. " +
            (Updater.lastStatus(this).ifBlank { "Amaanah checks for new versions a few times a day and installs them itself." }) +
            if (canInstall) "" else "\n\nFirst, allow Amaanah to install its own updates:"
        v<Button>(R.id.allowInstall).visibility = if (canInstall) android.view.View.GONE else android.view.View.VISIBLE
        v<TextView>(R.id.pairText).text = if (Hub.paired(this))
            "Paired as ${s.myName} with the command centre at ${s.hubHost}. Pair again if its address changes."
        else "Not paired yet. In Telegram, send the bot /amaanah pair YOUR-NAME, then paste the code here."
        v<TextView>(R.id.versionText).text = "Amaanah version " +
            packageManager.getPackageInfo(packageName, 0).versionName
    }

    private fun pick(code: Int) {
        val i = Intent(Intent.ACTION_OPEN_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("audio/*")
        startActivityForResult(i, code)
    }

    @Deprecated("Activity result API is in AndroidX, which this app doesn't use")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        val uri = data?.data ?: return
        if (resultCode != RESULT_OK) return
        val target = File(filesDir, if (requestCode == PICK_FAJR) "fajr" else "adhan")
        try {
            // Keep our own copy, so it still works if the original is moved or deleted.
            contentResolver.openInputStream(uri)!!.use { input ->
                target.outputStream().use { input.copyTo(it) }
            }
        } catch (e: Exception) {
            return toast("Couldn't read that file.")
        }
        var name = "chosen"
        contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
            if (it.moveToFirst()) name = it.getString(0) ?: name
        }
        if (requestCode == PICK_FAJR) s.fajrName = name else s.adhanName = name
        toast("Saved $name")
        refresh()
    }

    private fun toast(text: String) = Toast.makeText(this, text, Toast.LENGTH_LONG).show()

    companion object {
        private const val PICK_ADHAN = 21
        private const val PICK_FAJR = 22
    }
}
