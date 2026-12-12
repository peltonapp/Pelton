#import <WebKit/WebKit.h>

#import "PeltonNative.h"

// The page is told how tall the keyboard will be and how long it takes to get
// there before it starts to move, so the interface can move with it. WebKit
// itself only reports the new size once the keyboard has arrived, and scrolls
// the page under it meanwhile; that scroll is undone here.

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

    UIScrollView *scroll = web.scrollView;
    void (^pin)(void) = ^{
        if (!CGPointEqualToPoint(scroll.contentOffset, CGPointZero)) {
            scroll.contentOffset = CGPointZero;
        }
    };
    pin();
    dispatch_async(dispatch_get_main_queue(), pin);
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)((seconds + 0.05) * NSEC_PER_SEC)), dispatch_get_main_queue(), pin);
}

void PeltonKeyboardInstall(void) {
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
