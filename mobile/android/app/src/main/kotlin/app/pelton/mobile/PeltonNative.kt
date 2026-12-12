package app.pelton.mobile

import android.Manifest
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import android.util.Log
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import com.wails.app.WailsBridge
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * The calls between Go (internal/desktop/mobile_android.go) and the Android
 * side of Pelton. The native methods are implemented in Go; the others are
 * called by Go on its own threads.
 */
object PeltonNative {
    private const val TAG = "Pelton"
    private const val PREFS = "pelton"
    private const val ASKED_NOTIFICATIONS = "asked_notifications"
    const val NOTIFICATION_PERMISSION_REQUEST = 7101

    init {
        System.loadLibrary("wails")
    }

    private lateinit var context: Context
    private val main = Handler(Looper.getMainLooper())

    /** The activity on screen, for what needs one (asking for a permission). */
    @Volatile
    var activity: PeltonActivity? = null

    @Volatile
    private var permissionAnswer: CountDownLatch? = null

    @JvmStatic private external fun nativeRegister()
    @JvmStatic external fun nativeNotificationOpened(userInfo: String)
    @JvmStatic external fun nativeBackgroundSync(seconds: Int): Boolean
    @JvmStatic external fun nativeBackgroundSyncCancel()
    @JvmStatic external fun nativeWake()
    @JvmStatic external fun nativeEnergySavingChanged(active: Boolean)
    @JvmStatic external fun nativeScanned(text: String): Int
    @JvmStatic external fun nativeScanEnded(noCamera: Boolean)
    @JvmStatic external fun nativeCodeEntered(code: String?)

    /**
     * Shows a saved file in the app Android picks for its type, through the
     * FileProvider with read permission. 1 when an app took it, 0 when none
     * can show it.
     */
    @JvmStatic
    fun viewFile(path: String): Int {
        return try {
            val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", File(path))
            val intent = Intent(Intent.ACTION_VIEW)
                .setDataAndType(uri, context.contentResolver.getType(uri) ?: "*/*")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            (activity ?: context).startActivity(intent)
            1
        } catch (e: ActivityNotFoundException) {
            0
        } catch (e: IllegalArgumentException) {
            Log.w(TAG, "view a file", e)
            0
        }
    }

    /** Opens the scanner for a transfer from the desktop. */
    @JvmStatic
    fun startScan() {
        val current = activity
        if (current == null) {
            nativeScanEnded(false)
            return
        }
        main.post { current.startActivity(Intent(current, ScanActivity::class.java)) }
    }

    /** Closes the scanner once Go has the whole transfer. */
    @JvmStatic
    fun finishScan() {
        main.post { ScanActivity.current?.finishComplete() }
    }

    /** Asks for the one time code shown on the desktop. */
    @JvmStatic
    fun askCode(title: String, message: String) {
        main.post {
            val current = activity
            if (current == null || current.isFinishing) {
                nativeCodeEntered(null)
            } else {
                CodePrompt.show(current, title, message)
            }
        }
    }

    @Synchronized
    fun register(context: Context) {
        if (!this::context.isInitialized) {
            this.context = context.applicationContext
            nativeRegister()
        }
    }

    /**
     * Starts Go in this process if nothing has yet, which is the case when the
     * system starts Pelton for a background check or the mail service.
     */
    fun ensureRunning(context: Context) {
        register(context)
        WailsBridge.get(context).initialize()
    }

    @JvmStatic
    fun postNotification(json: String) {
        MailNotifications.post(context, json)
    }

    /** 0: not asked yet, 1: denied, 2: allowed. */
    @JvmStatic
    fun notificationStatus(): Int {
        val granted = Build.VERSION.SDK_INT < 33 ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) ==
            PackageManager.PERMISSION_GRANTED
        return when {
            granted && NotificationManagerCompat.from(context).areNotificationsEnabled() -> 2
            granted || askedNotifications() -> 1
            else -> 0
        }
    }

    /**
     * Asks for the notification permission the first time only, and waits for
     * the answer. Go calls it off the main thread.
     */
    @JvmStatic
    fun requestNotificationPermission(): Int {
        val status = notificationStatus()
        if (status != 0) {
            return if (status == 2) 1 else 0
        }
        val current = activity ?: return 0
        val answer = CountDownLatch(1)
        permissionAnswer = answer
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putBoolean(ASKED_NOTIFICATIONS, true).apply()
        main.post {
            ActivityCompat.requestPermissions(
                current,
                arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                NOTIFICATION_PERMISSION_REQUEST,
            )
        }
        answer.await(5, TimeUnit.MINUTES)
        permissionAnswer = null
        return if (notificationStatus() == 2) 1 else 0
    }

    fun onNotificationPermissionResult() {
        permissionAnswer?.countDown()
    }

    private fun askedNotifications(): Boolean =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(ASKED_NOTIFICATIONS, false)

    /**
     * on schedules the periodic check; instant also runs the service that
     * keeps the mail server connection open.
     */
    @JvmStatic
    fun setBackground(on: Boolean, instant: Boolean) {
        Background.apply(context, on, instant)
    }

    @JvmStatic
    fun openBatterySettings() {
        val intent = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            context.startActivity(intent)
        } catch (e: Exception) {
            Log.w(TAG, "open the battery settings", e)
        }
    }

    /** 1 when Android leaves Pelton out of battery optimisation. */
    @JvmStatic
    fun batteryExempt(): Int {
        val power = context.getSystemService(PowerManager::class.java)
        return if (power.isIgnoringBatteryOptimizations(context.packageName)) 1 else 0
    }

    /** Whether the app switcher may show a picture of the app. */
    @JvmStatic
    fun setPrivacyCover(on: Boolean) {
        PrivacyCover.enabled = on
        main.post { activity?.let { PrivacyCover.apply(it) } }
    }

    /** 1 while Battery Saver is on and the phone is not charging. */
    @JvmStatic
    fun energySaving(): Int = if (EnergySaver.active(context)) 1 else 0
}
