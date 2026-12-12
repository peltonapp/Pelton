#import <QuickLook/QuickLook.h>

#import "PeltonNative.h"

// Shows a saved attachment in QuickLook, the system's own document viewer,
// which zooms and pages a PDF without moving the app's page. The copy of the
// file is removed when the viewer is dismissed.

@interface PeltonPreviewSource : NSObject <QLPreviewControllerDataSource, QLPreviewControllerDelegate>
@property (nonatomic, strong) NSURL *url;
@end

static PeltonPreviewSource *source;

static UIViewController *topController(void) {
    UIViewController *top = UIApplication.sharedApplication.delegate.window.rootViewController;
    while (top.presentedViewController != nil && !top.presentedViewController.isBeingDismissed) {
        top = top.presentedViewController;
    }
    return top;
}

@implementation PeltonPreviewSource

- (NSInteger)numberOfPreviewItemsInPreviewController:(QLPreviewController *)controller {
    return 1;
}

- (id<QLPreviewItem>)previewController:(QLPreviewController *)controller previewItemAtIndex:(NSInteger)index {
    return self.url;
}

- (void)previewControllerDidDismiss:(QLPreviewController *)controller {
    [[NSFileManager defaultManager] removeItemAtURL:[self.url URLByDeletingLastPathComponent] error:nil];
    if (source == self) {
        source = nil;
    }
}

@end

int pelton_ios_preview_file(const char *cpath) {
    NSURL *url = [NSURL fileURLWithPath:[NSString stringWithUTF8String:cpath]];
    __block int shown = 0;
    void (^present)(void) = ^{
        if (![QLPreviewController canPreviewItem:url]) {
            return;
        }
        UIViewController *top = topController();
        if (top == nil) {
            return;
        }
        PeltonPreviewSource *next = [[PeltonPreviewSource alloc] init];
        next.url = url;
        QLPreviewController *controller = [[QLPreviewController alloc] init];
        controller.dataSource = next;
        controller.delegate = next;
        source = next;
        [top presentViewController:controller animated:YES completion:nil];
        shown = 1;
    };
    if ([NSThread isMainThread]) {
        present();
    } else {
        dispatch_sync(dispatch_get_main_queue(), present);
    }
    return shown;
}
