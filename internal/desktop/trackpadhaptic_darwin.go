//go:build darwin && !ios

package desktop

/*
#cgo CFLAGS: -x objective-c
#cgo LDFLAGS: -framework AppKit
#import <AppKit/AppKit.h>

// peltonTrackpadHaptic plays one of AppKit's three haptic patterns on a Force
// Touch trackpad. The system plays nothing on other hardware, with the
// trackpad's haptics turned off in System Settings, or while no finger rests
// on the trackpad.
static void peltonTrackpadHaptic(int pattern) {
    dispatch_async(dispatch_get_main_queue(), ^{
        [[NSHapticFeedbackManager defaultPerformer]
            performFeedbackPattern:(NSHapticFeedbackPattern)pattern
                   performanceTime:NSHapticFeedbackPerformanceTimeNow];
    });
}
*/
import "C"

func trackpadHaptic(pattern int) {
	C.peltonTrackpadHaptic(C.int(pattern))
}
