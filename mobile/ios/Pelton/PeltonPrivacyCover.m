#import "PeltonNative.h"

static BOOL coverEnabled;
static UIView *cover;

void pelton_ios_set_privacy_cover(int enabled) {
    dispatch_async(dispatch_get_main_queue(), ^{
        coverEnabled = enabled != 0;
    });
}

void PeltonPrivacyCoverShow(UIWindow *window) {
    if (!coverEnabled || window == nil || cover != nil) {
        return;
    }
    cover = [[UIView alloc] initWithFrame:window.bounds];
    cover.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
    cover.backgroundColor = UIColor.systemBackgroundColor;
    [window addSubview:cover];
}

void PeltonPrivacyCoverHide(void) {
    [cover removeFromSuperview];
    cover = nil;
}
