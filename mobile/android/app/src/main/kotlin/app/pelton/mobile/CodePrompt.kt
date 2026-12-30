package app.pelton.mobile

import android.app.Activity
import android.text.InputFilter
import android.text.InputType
import android.widget.EditText
import android.widget.FrameLayout
import androidx.appcompat.app.AlertDialog

/** The prompt for the one time code of a transfer from the desktop. */
object CodePrompt {
    fun show(activity: Activity, title: String, message: String) {
        val field = EditText(activity).apply {
            hint = "XXXXX-XXXXX"
            inputType = InputType.TYPE_CLASS_TEXT or
                InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS or
                InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
            filters = arrayOf(InputFilter.AllCaps(), InputFilter.LengthFilter(16))
            isSingleLine = true
        }
        val padding = (24 * activity.resources.displayMetrics.density).toInt()
        val frame = FrameLayout(activity).apply {
            setPadding(padding, 0, padding, 0)
            addView(field)
        }
        var answered = false
        AlertDialog.Builder(activity)
            .setTitle(title)
            .setMessage(message)
            .setView(frame)
            .setPositiveButton("Continue") { _, _ ->
                answered = true
                PeltonNative.nativeCodeEntered(field.text.toString())
            }
            .setNegativeButton("Cancel", null)
            .setOnDismissListener {
                if (!answered) {
                    PeltonNative.nativeCodeEntered(null)
                }
            }
            .show()
        field.requestFocus()
    }
}
