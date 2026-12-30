package app.pelton.mobile

import android.content.Intent
import android.os.Bundle
import com.wails.app.MainActivity

/**
 * Wails' activity with what Pelton adds: notification taps, the notification
 * permission answer and the privacy cover for the app switcher.
 */
class PeltonActivity : MainActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        PeltonNative.register(applicationContext)
        PeltonNative.activity = this
        super.onCreate(savedInstanceState)
        PrivacyCover.apply(this)
        if (savedInstanceState == null) {
            handleTap(intent)
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleTap(intent)
    }

    override fun onResume() {
        super.onResume()
        PeltonNative.activity = this
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == PeltonNative.NOTIFICATION_PERMISSION_REQUEST) {
            PeltonNative.onNotificationPermissionResult()
        }
    }

    override fun onDestroy() {
        if (PeltonNative.activity === this) {
            PeltonNative.activity = null
        }
        super.onDestroy()
    }

    private fun handleTap(intent: Intent?) {
        val userInfo = intent?.getStringExtra(MailNotifications.EXTRA_USER_INFO) ?: return
        intent.removeExtra(MailNotifications.EXTRA_USER_INFO)
        PeltonNative.nativeNotificationOpened(userInfo)
    }
}
