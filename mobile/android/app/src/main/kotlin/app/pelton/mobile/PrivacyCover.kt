package app.pelton.mobile

import android.app.Activity
import android.os.Build
import android.view.WindowManager

/**
 * Keeps mail out of the app switcher while the app lock is on. Android 13 and
 * later can drop just the switcher's picture; before that the only way is
 * FLAG_SECURE, which also blocks screenshots.
 */
object PrivacyCover {
    @Volatile
    var enabled = false

    fun apply(activity: Activity) {
        if (Build.VERSION.SDK_INT >= 33) {
            activity.setRecentsScreenshotEnabled(!enabled)
        } else if (enabled) {
            activity.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        } else {
            activity.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
        }
    }
}
