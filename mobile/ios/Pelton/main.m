#import <UIKit/UIKit.h>
#include <stdio.h>

#import "PeltonNative.h"

// WailsAppDelegate lives in the Go archive. It builds the window, starts the
// Go runtime once launching has finished and forwards the app lifecycle.
@interface WailsAppDelegate : UIResponder <UIApplicationDelegate>
@property (strong, nonatomic) UIWindow *window;
@end

// PeltonAppDelegate adds what the Wails delegate does not do: its own
// notification handling and the background refresh task. Both have to be set
// up before launching finishes, or a notification tap or a background launch
// that started the app is lost.
@interface PeltonAppDelegate : WailsAppDelegate
@end

@implementation PeltonAppDelegate

- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)launchOptions {
    BOOL launched = [super application:application didFinishLaunchingWithOptions:launchOptions];
    PeltonNotificationsInstall();
    PeltonBackgroundRegister();
    PeltonKeyboardInstall();
    return launched;
}

@end

// PeltonSceneDelegate adopts the scene lifecycle, which current iOS requires
// of every app. The Wails app delegate still builds the window the older way,
// so this attaches that window to the scene and passes on the lifecycle calls
// a scene-based app no longer gets.
@interface PeltonSceneDelegate : UIResponder <UIWindowSceneDelegate>
@end

@implementation PeltonSceneDelegate

- (id<UIApplicationDelegate>)appDelegate {
    return UIApplication.sharedApplication.delegate;
}

- (void)scene:(UIScene *)scene
    willConnectToSession:(UISceneSession *)session
                 options:(UISceneConnectionOptions *)connectionOptions {
    if (![scene isKindOfClass:[UIWindowScene class]]) {
        return;
    }
    UIWindowScene *windowScene = (UIWindowScene *)scene;
    id<UIApplicationDelegate> delegate = [self appDelegate];
    UIWindow *window = delegate.window;
    if (window == nil) {
        window = [[UIWindow alloc] initWithWindowScene:windowScene];
        window.rootViewController = [[UIViewController alloc] init];
        delegate.window = window;
    }
    window.windowScene = windowScene;
    window.frame = windowScene.coordinateSpace.bounds;
    [window makeKeyAndVisible];
}

- (void)sceneDidBecomeActive:(UIScene *)scene {
    PeltonPrivacyCoverHide();
    id<UIApplicationDelegate> delegate = [self appDelegate];
    if ([delegate respondsToSelector:@selector(applicationDidBecomeActive:)]) {
        [delegate applicationDidBecomeActive:UIApplication.sharedApplication];
    }
}

- (void)sceneWillResignActive:(UIScene *)scene {
    id<UIApplicationDelegate> delegate = [self appDelegate];
    if ([delegate respondsToSelector:@selector(applicationWillResignActive:)]) {
        [delegate applicationWillResignActive:UIApplication.sharedApplication];
    }
}

- (void)sceneWillEnterForeground:(UIScene *)scene {
    id<UIApplicationDelegate> delegate = [self appDelegate];
    if ([delegate respondsToSelector:@selector(applicationWillEnterForeground:)]) {
        [delegate applicationWillEnterForeground:UIApplication.sharedApplication];
    }
}

- (void)sceneDidEnterBackground:(UIScene *)scene {
    PeltonPrivacyCoverShow([self appDelegate].window);
    id<UIApplicationDelegate> delegate = [self appDelegate];
    if ([delegate respondsToSelector:@selector(applicationDidEnterBackground:)]) {
        [delegate applicationDidEnterBackground:UIApplication.sharedApplication];
    }
}

@end

int main(int argc, char *argv[]) {
    @autoreleasepool {
        // unbuffered, so what Go logs reaches the console at once.
        setvbuf(stdout, NULL, _IONBF, 0);
        setvbuf(stderr, NULL, _IONBF, 0);

        // Nothing else may run before UIApplicationMain: starting the Go
        // runtime alongside it breaks the launch handshake on a device. The
        // Wails delegate starts Go once launching has finished.
        return UIApplicationMain(argc, argv, nil, @"PeltonAppDelegate");
    }
}
