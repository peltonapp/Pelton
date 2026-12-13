#import <Security/Security.h>

#import "PeltonNative.h"

// Pelton's own Keychain items. They stay readable after the first unlock since
// boot, so a background refresh on a locked phone can still log in. They never
// leave the device, not even in a backup.
static NSString *const PeltonKeychainService = @"app.pelton.mobile.credentials";

static NSMutableDictionary *query(const char *key) {
    return [@{
        (__bridge id)kSecClass : (__bridge id)kSecClassGenericPassword,
        (__bridge id)kSecAttrService : PeltonKeychainService,
        (__bridge id)kSecAttrAccount : [NSString stringWithUTF8String:key],
    } mutableCopy];
}

int pelton_ios_keychain_set(const char *key, const char *value) {
    NSData *secret = [NSData dataWithBytes:value length:strlen(value)];
    SecItemDelete((__bridge CFDictionaryRef)query(key));
    NSMutableDictionary *item = query(key);
    item[(__bridge id)kSecValueData] = secret;
    item[(__bridge id)kSecAttrAccessible] = (__bridge id)kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly;
    return (int)SecItemAdd((__bridge CFDictionaryRef)item, NULL);
}

// The caller frees the result. status is errSecItemNotFound for a key that
// was never stored.
char *pelton_ios_keychain_get(const char *key, int *status) {
    NSMutableDictionary *q = query(key);
    q[(__bridge id)kSecReturnData] = @YES;
    q[(__bridge id)kSecMatchLimit] = (__bridge id)kSecMatchLimitOne;
    CFTypeRef result = NULL;
    OSStatus err = SecItemCopyMatching((__bridge CFDictionaryRef)q, &result);
    *status = (int)err;
    if (err != errSecSuccess || result == NULL) {
        return NULL;
    }
    NSData *data = (__bridge_transfer NSData *)result;
    char *out = malloc(data.length + 1);
    memcpy(out, data.bytes, data.length);
    out[data.length] = 0;
    return out;
}

int pelton_ios_keychain_delete(const char *key) {
    return (int)SecItemDelete((__bridge CFDictionaryRef)query(key));
}
