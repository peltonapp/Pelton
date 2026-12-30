#import <WebKit/WebKit.h>

#import "PeltonNative.h"

// The page is told how tall the keyboard will be and how long it takes to get
// there before it starts to move, so the interface can move with it. WebKit
// itself only reports the new size once the keyboard has arrived, and scrolls
// the page under it meanwhile; that scroll is undone here.

// The page fills the web view and never scrolls as a whole, so any offset the
// web view takes on is WebKit moving it for the keyboard. PeltonScrollPin
// puts it back the moment it changes, for as long as the web view lives.
@interface PeltonScrollPin : NSObject
@end

@implementation PeltonScrollPin

- (void)observeValueForKeyPath:(NSString *)keyPath
                      ofObject:(id)object
                        change:(NSDictionary<NSKeyValueChangeKey, id> *)change
                       context:(void *)context {
    UIScrollView *scroll = object;
    if (!CGPointEqualToPoint(scroll.contentOffset, CGPointZero)) {
        scroll.contentOffset = CGPointZero;
    }
}

@end

static PeltonScrollPin *scrollPin;
static __weak UIScrollView *pinned;

static void pinScroll(UIScrollView *scroll) {
    if (scroll == nil || pinned == scroll) {
        return;
    }
    if (scrollPin == nil) {
        scrollPin = [[PeltonScrollPin alloc] init];
    }
    pinned = scroll;
    scroll.bounces = NO;
    [scroll addObserver:scrollPin forKeyPath:@"contentOffset" options:NSKeyValueObservingOptionNew context:NULL];
}

static WKWebView *findWebView(UIView *view) {
    if ([view isKindOfClass:[WKWebView class]]) {
        return (WKWebView *)view;
    }
    for (UIView *child in view.subviews) {
        WKWebView *found = findWebView(child);
        if (found != nil) {
            return found;
        }
    }
    return nil;
}

static UIWindow *appWindow(void) {
    UIWindow *window = UIApplication.sharedApplication.delegate.window;
    if (window != nil) {
        return window;
    }
    for (UIScene *scene in UIApplication.sharedApplication.connectedScenes) {
        if ([scene isKindOfClass:[UIWindowScene class]]) {
            for (UIWindow *candidate in ((UIWindowScene *)scene).windows) {
                if (candidate.isKeyWindow) {
                    return candidate;
                }
            }
        }
    }
    return nil;
}

static void keyboardChanged(NSNotification *note) {
    UIWindow *window = appWindow();
    WKWebView *web = window != nil ? findWebView(window) : nil;
    if (web == nil) {
        return;
    }
    CGRect end = [note.userInfo[UIKeyboardFrameEndUserInfoKey] CGRectValue];
    CGRect inWindow = [window convertRect:end fromView:nil];
    CGFloat height = MAX(0, CGRectGetMaxY(window.bounds) - CGRectGetMinY(inWindow));
    if ([note.name isEqualToString:UIKeyboardWillHideNotification]) {
        height = 0;
    }
    double seconds = [note.userInfo[UIKeyboardAnimationDurationUserInfoKey] doubleValue];
    NSString *script = [NSString stringWithFormat:
        @"window.dispatchEvent(new CustomEvent('pelton-keyboard',{detail:{height:%d,duration:%d}}))",
        (int)lround(height), (int)lround(seconds * 1000)];
    [web evaluateJavaScript:script completionHandler:nil];

    pinScroll(web.scrollView);
    if (!CGPointEqualToPoint(web.scrollView.contentOffset, CGPointZero)) {
        web.scrollView.contentOffset = CGPointZero;
    }
}

// the web view is pinned as soon as it exists, not only once a keyboard has
// come up, so the first keyboard is already held.
static void pinWhenReady(int triesLeft) {
    UIWindow *window = appWindow();
    WKWebView *web = window != nil ? findWebView(window) : nil;
    if (web != nil) {
        pinScroll(web.scrollView);
        return;
    }
    if (triesLeft > 0) {
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.5 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
            pinWhenReady(triesLeft - 1);
        });
    }
}

void PeltonKeyboardInstall(void) {
    dispatch_async(dispatch_get_main_queue(), ^{
        pinWhenReady(40);
    });
    NSNotificationCenter *center = NSNotificationCenter.defaultCenter;
    for (NSNotificationName name in @[UIKeyboardWillChangeFrameNotification, UIKeyboardWillHideNotification]) {
        [center addObserverForName:name
                            object:nil
                             queue:NSOperationQueue.mainQueue
                        usingBlock:^(NSNotification *note) {
            keyboardChanged(note);
        }];
    }
}
