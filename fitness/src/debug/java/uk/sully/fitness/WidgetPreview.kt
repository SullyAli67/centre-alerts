package uk.sully.fitness

import android.app.Activity
import android.os.Bundle
import android.view.Gravity
import android.widget.FrameLayout

/** Test builds only: draws the widget at its usual home screen size so it can be photographed. */
class WidgetPreview : Activity() {
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val dp = resources.displayMetrics.density
        val box = FrameLayout(this).apply { setBackgroundColor(0xFF6E8296.toInt()) }
        box.addView(Widget.build(this).apply(this, box), FrameLayout.LayoutParams((330 * dp).toInt(), (160 * dp).toInt(), Gravity.CENTER))
        setContentView(box)
    }
}
