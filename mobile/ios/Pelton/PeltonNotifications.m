#import <UserNotifications/UserNotifications.h>

#import "PeltonNative.h"

// New-mail notifications share one thread, so Notification Center stacks them.
static NSString *const PeltonMailThread = @"new-mail";

@interface PeltonNotificationDelegate : NSObject <UNUserNotificationCenterDelegate>
@end

@implementation PeltonNotificationDelegate

// Without this a notification posted while Pelton is in front is not shown.
- (void)userNotificationCenter:(UNUserNotificationCenter *)center
       willPresentNotification:(UNNotification *)notification
         withCompletionHandler:(void (^)(UNNotificationPresentationOptions))completionHandler {
    completionHandler(UNNotificationPresentationOptionBanner | UNNotificationPresentationOptionList);
}

- (void)userNotificationCenter:(UNUserNotificationCenter *)center
    didReceiveNotificationResponse:(UNNotificationResponse *)response
             withCompletionHandler:(void (^)(void))completionHandler {
    if (![response.actionIdentifier isEqualToString:UNNotificationDismissActionIdentifier]) {
        NSDictionary *info = response.notification.request.content.userInfo ?: @{};
        NSData *data = [NSJSONSerialization isValidJSONObject:info]
            ? [NSJSONSerialization dataWithJSONObject:info options:0 error:nil]
            : nil;
        NSString *json = data ? [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding] : @"{}";
        PeltonNotificationOpened((char *)json.UTF8String);
    }
    completionHandler();
}

@end

static PeltonNotificationDelegate *peltonNotificationDelegate;

void PeltonNotificationsInstall(void) {
    if (peltonNotificationDelegate == nil) {
        peltonNotificationDelegate = [[PeltonNotificationDelegate alloc] init];
    }
    UNUserNotificationCenter.currentNotificationCenter.delegate = peltonNotificationDelegate;
}

static UNAuthorizationStatus currentStatus(void) {
    __block UNAuthorizationStatus status = UNAuthorizationStatusNotDetermined;
    dispatch_semaphore_t done = dispatch_semaphore_create(0);
    [UNUserNotificationCenter.currentNotificationCenter
        getNotificationSettingsWithCompletionHandler:^(UNNotificationSettings *settings) {
            status = settings.authorizationStatus;
            dispatch_semaphore_signal(done);
        }];
    dispatch_semaphore_wait(done, DISPATCH_TIME_FOREVER);
    return status;
}

// 0: not asked yet, 1: denied, 2: allowed.
int pelton_ios_notification_status(void) {
    switch (currentStatus()) {
    case UNAuthorizationStatusNotDetermined:
        return 0;
    case UNAuthorizationStatusDenied:
        return 1;
    default:
        return 2;
    }
}

// Asks only when the user has not answered yet; the system never shows its
// question twice. Blocks until answered, so it must not run on the main thread.
int pelton_ios_request_notification_permission(void) {
    int status = pelton_ios_notification_status();
    if (status != 0) {
        return status == 2;
    }
    __block BOOL granted = NO;
    dispatch_semaphore_t done = dispatch_semaphore_create(0);
    [UNUserNotificationCenter.currentNotificationCenter
        requestAuthorizationWithOptions:(UNAuthorizationOptionAlert | UNAuthorizationOptionSound | UNAuthorizationOptionBadge)
                      completionHandler:^(BOOL ok, NSError *error) {
                          granted = ok;
                          dispatch_semaphore_signal(done);
                      }];
    dispatch_semaphore_wait(done, DISPATCH_TIME_FOREVER);
    return granted;
}

// The number on the app icon; zero takes it away. Shown only once the user
// has allowed notifications, which is never asked for from here.
void pelton_ios_set_badge(int count) {
    NSInteger shown = count > 0 ? count : 0;
    if (@available(iOS 16.0, *)) {
        [UNUserNotificationCenter.currentNotificationCenter setBadgeCount:shown
                                                     withCompletionHandler:^(NSError *error) {
                                                         if (error != nil) {
                                                             NSLog(@"pelton: set badge: %@", error);
                                                         }
                                                     }];
        return;
    }
    dispatch_async(dispatch_get_main_queue(), ^{
        UIApplication.sharedApplication.applicationIconBadgeNumber = shown;
    });
}

// json: {"id", "title", "body", "messageId"}. messageId is left out for a
// notification about no single message. Posted without a sound, like on the
// desktop.
void pelton_ios_post_notification(const char *json) {
    NSData *data = [NSData dataWithBytes:json length:strlen(json)];
    NSDictionary *opts = [NSJSONSerialization JSONObjectWithData:data options:0 error:nil];
    if (![opts isKindOfClass:[NSDictionary class]]) {
        return;
    }
    if (pelton_ios_request_notification_permission() == 0) {
        return;
    }
    UNMutableNotificationContent *content = [[UNMutableNotificationContent alloc] init];
    content.title = [opts[@"title"] isKindOfClass:[NSString class]] ? opts[@"title"] : @"Pelton";
    content.body = [opts[@"body"] isKindOfClass:[NSString class]] ? opts[@"body"] : @"";
    content.threadIdentifier = PeltonMailThread;
    content.sound = nil;
    NSMutableDictionary *info = [NSMutableDictionary dictionary];
    for (NSString *key in @[ @"messageId", @"feedEntryId", @"chatRoom" ]) {
        if (opts[key] != nil && opts[key] != [NSNull null]) {
            info[key] = opts[key];
        }
    }
    content.userInfo = info;
    NSString *identifier = [opts[@"id"] isKindOfClass:[NSString class]] ? opts[@"id"] : [NSUUID UUID].UUIDString;
    UNNotificationRequest *request = [UNNotificationRequest requestWithIdentifier:identifier content:content trigger:nil];
    [UNUserNotificationCenter.currentNotificationCenter addNotificationRequest:request
                                                         withCompletionHandler:^(NSError *error) {
                                                             if (error != nil) {
                                                                 NSLog(@"pelton: post notification: %@", error);
                                                             }
                                                         }];
}
