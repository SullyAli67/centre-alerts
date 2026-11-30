package uk.sully.centre

import android.content.Context
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/** Small building blocks so every screen in Amaanah looks the same. */
object Ui {
    fun dp(c: Context, v: Int) = (v * c.resources.displayMetrics.density).toInt()
    fun color(c: Context, id: Int) = c.resources.getColor(id, c.theme)

    /** A scrolling page with a big title. Returns (page, column to add cards to). */
    fun page(c: Context, title: String, subtitle: String? = null): Pair<ScrollView, LinearLayout> {
        val column = LinearLayout(c).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(c, 16), dp(c, 14), dp(c, 16), dp(c, 24))
        }
        column.addView(text(c, title, 28f, R.color.green, bold = true))
        if (subtitle != null) column.addView(text(c, subtitle, 15f, R.color.muted).also {
            (it.layoutParams as? LinearLayout.LayoutParams)?.bottomMargin = dp(c, 12)
        })
        val scroll = ScrollView(c).apply { isFillViewport = true; addView(column) }
        return scroll to column
    }

    fun card(c: Context, accent: Int? = null): LinearLayout = LinearLayout(c).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(c, 18), dp(c, 16), dp(c, 18), dp(c, 16))
        background = GradientDrawable().apply {
            cornerRadius = dp(c, 20).toFloat()
            setColor(accent ?: color(c, R.color.card))
        }
        layoutParams = LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(c, 14) }
    }

    fun text(c: Context, s: CharSequence, size: Float, colorId: Int, bold: Boolean = false): TextView =
        TextView(c).apply {
            text = s
            textSize = size
            setTextColor(color(c, colorId))
            if (bold) setTypeface(typeface, Typeface.BOLD)
            layoutParams = LinearLayout.LayoutParams(-1, -2)
        }

    /** A rounded button-like chip. */
    fun chip(c: Context, label: String, selected: Boolean, onTap: () -> Unit): TextView =
        TextView(c).apply {
            text = label
            textSize = 14f
            gravity = Gravity.CENTER
            setPadding(dp(c, 12), dp(c, 9), dp(c, 12), dp(c, 9))
            setTextColor(if (selected) 0xFF1F2937.toInt() else color(c, R.color.ink))
            if (selected) setTypeface(typeface, Typeface.BOLD)
            background = GradientDrawable().apply {
                cornerRadius = dp(c, 14).toFloat()
                if (selected) setColor(color(c, R.color.gold)) else {
                    setColor(0x00000000)
                    setStroke(dp(c, 1), color(c, R.color.muted))
                }
            }
            layoutParams = LinearLayout.LayoutParams(0, -2, 1f).apply {
                marginEnd = dp(c, 6)
            }
            setOnClickListener { onTap() }
        }

    fun row(c: Context): LinearLayout = LinearLayout(c).apply {
        orientation = LinearLayout.HORIZONTAL
        layoutParams = LinearLayout.LayoutParams(-1, -2)
    }

    fun gap(c: Context, h: Int) = View(c).apply { layoutParams = LinearLayout.LayoutParams(1, dp(c, h)) }
}

/** The pages that are still to come, so the tabs already show the plan. */
object ComingSoon {
    fun build(c: Context, title: String, intro: String, items: List<String>): ScrollView {
        val (page, column) = Ui.page(c, title, intro)
        val card = Ui.card(c)
        card.addView(Ui.text(c, "Coming next", 17f, R.color.ink, bold = true))
        card.addView(Ui.gap(c, 6))
        for (item in items) card.addView(Ui.text(c, "•  $item", 15f, R.color.muted).apply {
            setPadding(0, Ui.dp(c, 4), 0, Ui.dp(c, 4))
        })
        column.addView(card)
        return page
    }
}
