#import <BackgroundTasks/BackgroundTasks.h>

#import "PeltonNative.h"

// Also listed under BGTaskSchedulerPermittedIdentifiers in Info.plist.
static NSString *const PeltonRefreshTask = @"app.pelton.mobile.refresh";
static NSString *const PeltonRefreshEnabled = @"PeltonBackgroundRefresh";

// The time Go gets for one check. iOS allows a refresh task about 30 seconds
// before it ends the app; this leaves room to report back.
static const int PeltonRefreshSeconds = 20;

// The earliest the next check may run. iOS decides when it really does, from
// how often the app is used, the battery and the network.
static const NSTimeInterval PeltonRefreshInterval = 15 * 60;

static void schedule(void) {
    if (![NSUserDefaults.standardUserDefaults boolForKey:PeltonRefreshEnabled]) {
        return;
    }
    BGAppRefreshTaskRequest *request = [[BGAppRefreshTaskRequest alloc] initWithIdentifier:PeltonRefreshTask];
    request.earliestBeginDate = [NSDate dateWithTimeIntervalSinceNow:PeltonRefreshInterval];
    NSError *error = nil;
    if (![BGTaskScheduler.sharedScheduler submitTaskRequest:request error:&error]) {
        NSLog(@"pelton: schedule background refresh: %@", error);
    }
}

static void run(BGAppRefreshTask *task) {
    schedule();
    task.expirationHandler = ^{
        PeltonBackgroundSyncCancel();
    };
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY, 0), ^{
        int ok = PeltonBackgroundSync(PeltonRefreshSeconds);
        [task setTaskCompletedWithSuccess:ok != 0];
    });
}

void PeltonBackgroundRegister(void) {
    [BGTaskScheduler.sharedScheduler registerForTaskWithIdentifier:PeltonRefreshTask
                                                        usingQueue:nil
                                                     launchHandler:^(BGTask *task) {
                                                         run((BGAppRefreshTask *)task);
                                                     }];
    [NSNotificationCenter.defaultCenter addObserverForName:UIApplicationDidEnterBackgroundNotification
                                                    object:nil
                                                     queue:NSOperationQueue.mainQueue
                                                usingBlock:^(NSNotification *note) {
                                                    schedule();
                                                }];
}

void pelton_ios_set_background_refresh(int enabled) {
    [NSUserDefaults.standardUserDefaults setBool:enabled != 0 forKey:PeltonRefreshEnabled];
    if (enabled) {
        schedule();
    } else {
        [BGTaskScheduler.sharedScheduler cancelTaskRequestWithIdentifier:PeltonRefreshTask];
    }
}
