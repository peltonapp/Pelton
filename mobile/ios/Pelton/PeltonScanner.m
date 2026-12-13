#import <AVFoundation/AVFoundation.h>

#import "PeltonNative.h"

// The scanner for a transfer from the desktop: the camera, looking for QR
// codes, with a line saying how many of the transfer's codes it has. Every
// code it reads goes to Go, which closes it once the transfer is complete.

@interface PeltonScannerController : UIViewController <AVCaptureMetadataOutputObjectsDelegate>
@property (nonatomic, strong) AVCaptureSession *session;
@property (nonatomic, strong) AVCaptureVideoPreviewLayer *preview;
@property (nonatomic, strong) UILabel *status;
@property (nonatomic, copy) NSString *last;
@end

static PeltonScannerController *scanner;
static void (^afterScanner)(void);
static BOOL dismissing;
static dispatch_queue_t scanQueue;

static UIViewController *topController(void) {
    UIViewController *top = UIApplication.sharedApplication.delegate.window.rootViewController;
    while (top.presentedViewController != nil && !top.presentedViewController.isBeingDismissed) {
        top = top.presentedViewController;
    }
    return top;
}

static void closeScanner(BOOL notifyGo) {
    PeltonScannerController *current = scanner;
    if (current == nil) {
        return;
    }
    scanner = nil;
    dismissing = YES;
    [current.session stopRunning];
    [current dismissViewControllerAnimated:YES completion:^{
        dismissing = NO;
        if (notifyGo) {
            PeltonScanEnded(0);
        }
        void (^next)(void) = afterScanner;
        afterScanner = nil;
        if (next) {
            next();
        }
    }];
}

@implementation PeltonScannerController

- (void)viewDidLoad {
    [super viewDidLoad];
    self.view.backgroundColor = UIColor.blackColor;

    self.session = [[AVCaptureSession alloc] init];
    AVCaptureDevice *camera = [AVCaptureDevice defaultDeviceWithMediaType:AVMediaTypeVideo];
    AVCaptureDeviceInput *input = camera ? [AVCaptureDeviceInput deviceInputWithDevice:camera error:nil] : nil;
    if (input != nil && [self.session canAddInput:input]) {
        [self.session addInput:input];
        AVCaptureMetadataOutput *output = [[AVCaptureMetadataOutput alloc] init];
        if ([self.session canAddOutput:output]) {
            [self.session addOutput:output];
            [output setMetadataObjectsDelegate:self queue:scanQueue];
            output.metadataObjectTypes = @[ AVMetadataObjectTypeQRCode ];
        }
    }
    self.preview = [AVCaptureVideoPreviewLayer layerWithSession:self.session];
    self.preview.videoGravity = AVLayerVideoGravityResizeAspectFill;
    [self.view.layer addSublayer:self.preview];

    self.status = [[UILabel alloc] init];
    self.status.text = input != nil ? @"Point the camera at the code on your computer." : @"No camera to scan with.";
    self.status.textColor = UIColor.whiteColor;
    self.status.numberOfLines = 0;
    self.status.textAlignment = NSTextAlignmentCenter;
    self.status.font = [UIFont preferredFontForTextStyle:UIFontTextStyleHeadline];
    self.status.translatesAutoresizingMaskIntoConstraints = NO;
    [self.view addSubview:self.status];

    UIButton *cancel = [UIButton buttonWithType:UIButtonTypeSystem];
    [cancel setTitle:@"Cancel" forState:UIControlStateNormal];
    cancel.titleLabel.font = [UIFont preferredFontForTextStyle:UIFontTextStyleBody];
    [cancel setTitleColor:UIColor.whiteColor forState:UIControlStateNormal];
    [cancel addTarget:self action:@selector(cancel) forControlEvents:UIControlEventTouchUpInside];
    cancel.translatesAutoresizingMaskIntoConstraints = NO;
    [self.view addSubview:cancel];

    UILayoutGuide *safe = self.view.safeAreaLayoutGuide;
    [NSLayoutConstraint activateConstraints:@[
        [self.status.leadingAnchor constraintEqualToAnchor:safe.leadingAnchor constant:24],
        [self.status.trailingAnchor constraintEqualToAnchor:safe.trailingAnchor constant:-24],
        [self.status.bottomAnchor constraintEqualToAnchor:cancel.topAnchor constant:-16],
        [cancel.centerXAnchor constraintEqualToAnchor:safe.centerXAnchor],
        [cancel.bottomAnchor constraintEqualToAnchor:safe.bottomAnchor constant:-24],
    ]];
}

- (void)viewDidLayoutSubviews {
    [super viewDidLayoutSubviews];
    self.preview.frame = self.view.bounds;
}

- (void)viewDidAppear:(BOOL)animated {
    [super viewDidAppear:animated];
    dispatch_async(scanQueue, ^{
        [self.session startRunning];
    });
}

- (void)cancel {
    closeScanner(YES);
}

- (void)captureOutput:(AVCaptureOutput *)output
    didOutputMetadataObjects:(NSArray<__kindof AVMetadataObject *> *)objects
              fromConnection:(AVCaptureConnection *)connection {
    for (AVMetadataObject *object in objects) {
        if (![object isKindOfClass:[AVMetadataMachineReadableCodeObject class]]) {
            continue;
        }
        NSString *text = ((AVMetadataMachineReadableCodeObject *)object).stringValue;
        if (text == nil || [text isEqualToString:self.last]) {
            continue;
        }
        self.last = text;
        int progress = PeltonScanned((char *)text.UTF8String);
        if (progress < 0) {
            continue;
        }
        int have = progress >> 8, need = progress & 0xff;
        dispatch_async(dispatch_get_main_queue(), ^{
            self.status.text = need > 1
                ? [NSString stringWithFormat:@"Read %d of %d codes. Keep the camera on the screen.", have, need]
                : @"Code read.";
        });
    }
}

@end

static void present(void) {
    scanner = [[PeltonScannerController alloc] init];
    scanner.modalPresentationStyle = UIModalPresentationFullScreen;
    [topController() presentViewController:scanner animated:YES completion:nil];
}

void pelton_ios_start_scan(void) {
    dispatch_async(dispatch_get_main_queue(), ^{
        if (scanQueue == nil) {
            scanQueue = dispatch_queue_create("app.pelton.mobile.scan", DISPATCH_QUEUE_SERIAL);
        }
        switch ([AVCaptureDevice authorizationStatusForMediaType:AVMediaTypeVideo]) {
        case AVAuthorizationStatusAuthorized:
            present();
            break;
        case AVAuthorizationStatusNotDetermined:
            [AVCaptureDevice requestAccessForMediaType:AVMediaTypeVideo completionHandler:^(BOOL granted) {
                dispatch_async(dispatch_get_main_queue(), ^{
                    if (granted) {
                        present();
                    } else {
                        PeltonScanEnded(1);
                    }
                });
            }];
            break;
        default:
            PeltonScanEnded(1);
            break;
        }
    });
}

void pelton_ios_finish_scan(void) {
    dispatch_async(dispatch_get_main_queue(), ^{
        closeScanner(NO);
    });
}

void pelton_ios_ask_code(const char *ctitle, const char *cmessage) {
    NSString *title = [NSString stringWithUTF8String:ctitle];
    NSString *message = [NSString stringWithUTF8String:cmessage];
    dispatch_async(dispatch_get_main_queue(), ^{
        void (^ask)(void) = ^{
            UIAlertController *alert = [UIAlertController alertControllerWithTitle:title
                                                                           message:message
                                                                    preferredStyle:UIAlertControllerStyleAlert];
            [alert addTextFieldWithConfigurationHandler:^(UITextField *field) {
                field.placeholder = @"XXXXX-XXXXX";
                field.autocapitalizationType = UITextAutocapitalizationTypeAllCharacters;
                field.autocorrectionType = UITextAutocorrectionTypeNo;
                field.spellCheckingType = UITextSpellCheckingTypeNo;
                field.textContentType = UITextContentTypeOneTimeCode;
            }];
            [alert addAction:[UIAlertAction actionWithTitle:@"Cancel"
                                                      style:UIAlertActionStyleCancel
                                                    handler:^(UIAlertAction *action) {
                                                        PeltonCodeEntered(NULL);
                                                    }]];
            [alert addAction:[UIAlertAction actionWithTitle:@"Continue"
                                                      style:UIAlertActionStyleDefault
                                                    handler:^(UIAlertAction *action) {
                                                        NSString *typed = alert.textFields.firstObject.text ?: @"";
                                                        PeltonCodeEntered((char *)typed.UTF8String);
                                                    }]];
            [topController() presentViewController:alert animated:YES completion:nil];
        };
        if (scanner != nil || dismissing) {
            afterScanner = ask;
        } else {
            ask();
        }
    });
}
