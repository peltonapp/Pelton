package app.pelton.mobile

import android.app.Application

class PeltonApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        MailNotifications.createChannels(this)
        PeltonNative.register(this)
        EnergySaver.watch(this)
    }
}
