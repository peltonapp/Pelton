//go:build android

package desktop

/*
#include <jni.h>
#include <stdlib.h>
#include <string.h>

// The app's PeltonNative class (mobile/android), which registers itself
// before Go is asked for anything. Go calls its static methods from its own
// threads, which have to be attached to the VM for the call.
static JavaVM *peltonVM;
static jclass peltonNative;

static void peltonRegister(JNIEnv *env, jclass cls) {
	if (peltonNative != NULL) {
		return;
	}
	(*env)->GetJavaVM(env, &peltonVM);
	peltonNative = (*env)->NewGlobalRef(env, cls);
}

static JNIEnv *peltonEnv(int *attached) {
	*attached = 0;
	if (peltonVM == NULL || peltonNative == NULL) {
		return NULL;
	}
	JNIEnv *env = NULL;
	jint r = (*peltonVM)->GetEnv(peltonVM, (void **)&env, JNI_VERSION_1_6);
	if (r == JNI_EDETACHED) {
		if ((*peltonVM)->AttachCurrentThread(peltonVM, &env, NULL) != 0) {
			return NULL;
		}
		*attached = 1;
	} else if (r != JNI_OK) {
		return NULL;
	}
	return env;
}

static void peltonDone(JNIEnv *env, int attached) {
	if ((*env)->ExceptionCheck(env)) {
		(*env)->ExceptionDescribe(env);
		(*env)->ExceptionClear(env);
	}
	if (attached) {
		(*peltonVM)->DetachCurrentThread(peltonVM);
	}
}

static jmethodID peltonMethod(JNIEnv *env, const char *name, const char *sig) {
	jmethodID m = (*env)->GetStaticMethodID(env, peltonNative, name, sig);
	if (m == NULL) {
		(*env)->ExceptionClear(env);
	}
	return m;
}

static void peltonCallString(const char *name, const char *arg) {
	int attached;
	JNIEnv *env = peltonEnv(&attached);
	if (env == NULL) return;
	jmethodID m = peltonMethod(env, name, "(Ljava/lang/String;)V");
	if (m != NULL) {
		jstring s = (*env)->NewStringUTF(env, arg);
		(*env)->CallStaticVoidMethod(env, peltonNative, m, s);
		(*env)->DeleteLocalRef(env, s);
	}
	peltonDone(env, attached);
}

static void peltonCallBools(const char *name, int a, int b) {
	int attached;
	JNIEnv *env = peltonEnv(&attached);
	if (env == NULL) return;
	jmethodID m = peltonMethod(env, name, "(ZZ)V");
	if (m != NULL) {
		(*env)->CallStaticVoidMethod(env, peltonNative, m, (jboolean)a, (jboolean)b);
	}
	peltonDone(env, attached);
}

static void peltonCallStrings(const char *name, const char *a, const char *b) {
	int attached;
	JNIEnv *env = peltonEnv(&attached);
	if (env == NULL) return;
	jmethodID m = peltonMethod(env, name, "(Ljava/lang/String;Ljava/lang/String;)V");
	if (m != NULL) {
		jstring sa = (*env)->NewStringUTF(env, a);
		jstring sb = (*env)->NewStringUTF(env, b);
		(*env)->CallStaticVoidMethod(env, peltonNative, m, sa, sb);
		(*env)->DeleteLocalRef(env, sa);
		(*env)->DeleteLocalRef(env, sb);
	}
	peltonDone(env, attached);
}

static void peltonCallVoid(const char *name) {
	int attached;
	JNIEnv *env = peltonEnv(&attached);
	if (env == NULL) return;
	jmethodID m = peltonMethod(env, name, "()V");
	if (m != NULL) {
		(*env)->CallStaticVoidMethod(env, peltonNative, m);
	}
	peltonDone(env, attached);
}

static void peltonCallBool(const char *name, int a) {
	int attached;
	JNIEnv *env = peltonEnv(&attached);
	if (env == NULL) return;
	jmethodID m = peltonMethod(env, name, "(Z)V");
	if (m != NULL) {
		(*env)->CallStaticVoidMethod(env, peltonNative, m, (jboolean)a);
	}
	peltonDone(env, attached);
}

static int peltonCallInt(const char *name, int fallback) {
	int attached;
	JNIEnv *env = peltonEnv(&attached);
	if (env == NULL) return fallback;
	int result = fallback;
	jmethodID m = peltonMethod(env, name, "()I");
	if (m != NULL) {
		result = (*env)->CallStaticIntMethod(env, peltonNative, m);
	}
	peltonDone(env, attached);
	return result;
}

static int peltonCallStringInt(const char *name, const char *arg, int fallback) {
	int attached;
	JNIEnv *env = peltonEnv(&attached);
	if (env == NULL) return fallback;
	int result = fallback;
	jmethodID m = peltonMethod(env, name, "(Ljava/lang/String;)I");
	if (m != NULL) {
		jstring s = (*env)->NewStringUTF(env, arg);
		result = (*env)->CallStaticIntMethod(env, peltonNative, m, s);
		(*env)->DeleteLocalRef(env, s);
	}
	peltonDone(env, attached);
	return result;
}

static char *peltonString(JNIEnv *env, jstring s) {
	if (s == NULL) return NULL;
	const char *chars = (*env)->GetStringUTFChars(env, s, NULL);
	if (chars == NULL) return NULL;
	char *copy = strdup(chars);
	(*env)->ReleaseStringUTFChars(env, s, chars);
	return copy;
}
*/
import "C"

import (
	"encoding/json"
	"unsafe"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"

	"github.com/peltonapp/Pelton/internal/credentials"
)

// phoneSecureStore is Wails' Keystore-backed storage, which works whether or
// not the phone is locked.
func phoneSecureStore() credentials.Backend {
	return wailsSecureStore{}
}

func callNative(name string, fn func(*C.char)) {
	cname := C.CString(name)
	defer C.free(unsafe.Pointer(cname))
	fn(cname)
}

func callNativeString(name, arg string) {
	callNative(name, func(cname *C.char) {
		carg := C.CString(arg)
		defer C.free(unsafe.Pointer(carg))
		C.peltonCallString(cname, carg)
	})
}

func callNativeBool(name string, on bool) {
	callNative(name, func(cname *C.char) { C.peltonCallBool(cname, cbool(on)) })
}

func callNativeInt(name string, fallback int) int {
	result := fallback
	callNative(name, func(cname *C.char) { result = int(C.peltonCallInt(cname, C.int(fallback))) })
	return result
}

func cbool(b bool) C.int {
	if b {
		return 1
	}
	return 0
}

// postMobileNotification shows a new-mail notification on the "New mail"
// channel. Without the permission it is dropped; asking is the UI's part.
func postMobileNotification(n notification) {
	if payload := mobileNotificationPayload(n); payload != "" {
		callNativeString("postNotification", payload)
	}
}

func mobileNotificationStatus() string {
	switch callNativeInt("notificationStatus", 0) {
	case 1:
		return notificationPermissionDenied
	case 2:
		return notificationPermissionGranted
	default:
		return notificationPermissionUndetermined
	}
}

// mobileSetBadge reports false: Android shows no count on the app icon.
func mobileSetBadge(int) bool { return false }

func mobileRequestNotifications() bool {
	return callNativeInt("requestNotificationPermission", 0) != 0
}

// setPhoneBackground schedules or cancels the periodic check, and starts or
// stops the service that keeps the connection open.
func setPhoneBackground(on, instant bool) {
	callNative("setBackground", func(cname *C.char) { C.peltonCallBools(cname, cbool(on), cbool(instant)) })
}

func mobileOpenBatterySettings() {
	callNative("openBatterySettings", func(cname *C.char) { C.peltonCallVoid(cname) })
}

func mobileBatteryExempt() bool {
	return callNativeInt("batteryExempt", 0) != 0
}

func setPhonePrivacyCover(on bool) {
	callNativeBool("setPrivacyCover", on)
}

// mobileViewFile opens a saved file in the app Android picks for it; false
// when no app can show it.
func mobileViewFile(path string) bool {
	result := 0
	callNative("viewFile", func(cname *C.char) {
		cpath := C.CString(path)
		defer C.free(unsafe.Pointer(cpath))
		result = int(C.peltonCallStringInt(cname, cpath, 0))
	})
	return result != 0
}

// Android has no on-device model Pelton writes preview summaries with.

func mobileSummaryAvailable() bool { return false }

func mobileSummarize(string, string) (string, int) { return "", summaryNotNow }

func mobileSummarizeStop() {}

func nativeStartScan() {
	callNative("startScan", func(cname *C.char) { C.peltonCallVoid(cname) })
}

func nativeFinishScan() {
	callNative("finishScan", func(cname *C.char) { C.peltonCallVoid(cname) })
}

func nativeAskCode(title, message string) {
	callNative("askCode", func(cname *C.char) {
		ctitle := C.CString(title)
		defer C.free(unsafe.Pointer(ctitle))
		cmessage := C.CString(message)
		defer C.free(unsafe.Pointer(cmessage))
		C.peltonCallStrings(cname, ctitle, cmessage)
	})
}

//export Java_app_pelton_mobile_PeltonNative_nativeScanned
func Java_app_pelton_mobile_PeltonNative_nativeScanned(env *C.JNIEnv, cls C.jclass, text C.jstring) C.jint {
	raw := C.peltonString(env, text)
	if raw == nil {
		return -1
	}
	defer C.free(unsafe.Pointer(raw))
	return C.jint(phoneScanned(C.GoString(raw)))
}

//export Java_app_pelton_mobile_PeltonNative_nativeScanEnded
func Java_app_pelton_mobile_PeltonNative_nativeScanEnded(env *C.JNIEnv, cls C.jclass, noCamera C.jboolean) {
	phoneScanEnded(noCamera != C.JNI_FALSE)
}

//export Java_app_pelton_mobile_PeltonNative_nativeCodeEntered
func Java_app_pelton_mobile_PeltonNative_nativeCodeEntered(env *C.JNIEnv, cls C.jclass, code C.jstring) {
	raw := C.peltonString(env, code)
	if raw == nil {
		phoneCodeEntered(nil)
		return
	}
	typed := C.GoString(raw)
	C.free(unsafe.Pointer(raw))
	phoneCodeEntered(&typed)
}

//export Java_app_pelton_mobile_PeltonNative_nativeRegister
func Java_app_pelton_mobile_PeltonNative_nativeRegister(env *C.JNIEnv, cls C.jclass) {
	C.peltonRegister(env, cls)
}

//export Java_app_pelton_mobile_PeltonNative_nativeNotificationOpened
func Java_app_pelton_mobile_PeltonNative_nativeNotificationOpened(env *C.JNIEnv, cls C.jclass, userInfo C.jstring) {
	raw := C.peltonString(env, userInfo)
	info := map[string]any{}
	if raw != nil {
		_ = json.Unmarshal([]byte(C.GoString(raw)), &info)
		C.free(unsafe.Pointer(raw))
	}
	phoneNotificationOpened(info)
}

//export Java_app_pelton_mobile_PeltonNative_nativeBackgroundSync
func Java_app_pelton_mobile_PeltonNative_nativeBackgroundSync(env *C.JNIEnv, cls C.jclass, seconds C.jint) C.jboolean {
	if runPhoneBackgroundSync(int(seconds)) {
		return C.JNI_TRUE
	}
	return C.JNI_FALSE
}

//export Java_app_pelton_mobile_PeltonNative_nativeBackgroundSyncCancel
func Java_app_pelton_mobile_PeltonNative_nativeBackgroundSyncCancel(env *C.JNIEnv, cls C.jclass) {
	cancelPhoneBackgroundSync()
}

// Java_app_pelton_mobile_PeltonNative_nativeWake runs when the phone leaves
// Doze while the mail service is running: connections may have died in the
// meantime, so the mail is synced at once.
//
//export Java_app_pelton_mobile_PeltonNative_nativeWake
func Java_app_pelton_mobile_PeltonNative_nativeWake(env *C.JNIEnv, cls C.jclass) {
	phone.mu.Lock()
	a := phone.app
	phone.mu.Unlock()
	if a != nil {
		a.refreshOnForeground()
	}
}

// watchEnergy reads Battery Saver once; the app's EnergySaver receiver
// reports changes through nativeEnergySavingChanged for the process's whole
// life, which Wails' own receivers, registered only while the activity is
// visible, do not.
func (a *App) watchEnergy() {
	setEnergySaving(callNativeInt("energySaving", 0) != 0)
}

//export Java_app_pelton_mobile_PeltonNative_nativeEnergySavingChanged
func Java_app_pelton_mobile_PeltonNative_nativeEnergySavingChanged(env *C.JNIEnv, cls C.jclass, active C.jboolean) {
	setEnergySaving(active != C.JNI_FALSE)
}

// watchForeground refreshes mail each time the app returns to the front.
func (a *App) watchForeground() {
	if a.wapp == nil {
		return
	}
	a.wapp.Event.OnApplicationEvent(events.Android.ActivityStarted, func(*application.ApplicationEvent) {
		a.phoneCameBack()
	})
	a.wapp.Event.OnApplicationEvent(events.Android.ActivityResumed, func(*application.ApplicationEvent) {
		a.refreshOnForeground()
	})
	a.wapp.Event.OnApplicationEvent(events.Android.ActivityStopped, func(*application.ApplicationEvent) {
		a.phoneWentAway()
	})
}
