#import "FFSession.h"
#import "FFUtils.h"

static NSString * const kServerURL = @"ff.serverURL";
static NSString * const kAuthMode = @"ff.authMode";
static NSString * const kDevUserId = @"ff.devUserId";
static NSString * const kDevEmail = @"ff.devEmail";
static NSString * const kDevDisplayName = @"ff.devDisplayName";
static NSString * const kSupabaseURL = @"ff.supabaseURL";
static NSString * const kSupabaseAnonKey = @"ff.supabaseAnonKey";
static NSString * const kAccessToken = @"ff.accessToken";
static NSString * const kUserEmail = @"ff.userEmail";
static NSString * const kUserDisplayName = @"ff.userDisplayName";

@implementation FFSession

+ (instancetype)shared {
    static FFSession *instance = nil;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        instance = [[FFSession alloc] init];
        [instance load];
    });
    return instance;
}

- (void)load {
    NSUserDefaults *d = [NSUserDefaults standardUserDefaults];
    NSString *fallbackURL = [[NSBundle mainBundle] objectForInfoDictionaryKey:@"API_BASE_URL"];
    if (fallbackURL.length == 0) fallbackURL = @"http://localhost:3000/api";

    self.serverURL = [d stringForKey:kServerURL] ?: fallbackURL;
    self.authMode = [d stringForKey:kAuthMode] ?: @"dev";
    self.devUserId = [d stringForKey:kDevUserId] ?: @"";
    self.devEmail = [d stringForKey:kDevEmail] ?: @"";
    self.devDisplayName = [d stringForKey:kDevDisplayName] ?: @"";
    self.supabaseURL = [d stringForKey:kSupabaseURL] ?: ([[NSBundle mainBundle] objectForInfoDictionaryKey:@"SUPABASE_URL"] ?: @"");
    self.supabaseAnonKey = [d stringForKey:kSupabaseAnonKey] ?: ([[NSBundle mainBundle] objectForInfoDictionaryKey:@"SUPABASE_ANON_KEY"] ?: @"");
    self.accessToken = [d stringForKey:kAccessToken] ?: @"";
    self.userEmail = [d stringForKey:kUserEmail] ?: @"";
    self.userDisplayName = [d stringForKey:kUserDisplayName] ?: @"";
}

- (void)save {
    NSUserDefaults *d = [NSUserDefaults standardUserDefaults];
    [d setObject:self.serverURL ?: @"" forKey:kServerURL];
    [d setObject:self.authMode ?: @"dev" forKey:kAuthMode];
    [d setObject:self.devUserId ?: @"" forKey:kDevUserId];
    [d setObject:self.devEmail ?: @"" forKey:kDevEmail];
    [d setObject:self.devDisplayName ?: @"" forKey:kDevDisplayName];
    [d setObject:self.supabaseURL ?: @"" forKey:kSupabaseURL];
    [d setObject:self.supabaseAnonKey ?: @"" forKey:kSupabaseAnonKey];
    [d setObject:self.accessToken ?: @"" forKey:kAccessToken];
    [d setObject:self.userEmail ?: @"" forKey:kUserEmail];
    [d setObject:self.userDisplayName ?: @"" forKey:kUserDisplayName];
    [d synchronize];
}

- (void)clear {
    self.devUserId = @"";
    self.devEmail = @"";
    self.devDisplayName = @"";
    self.accessToken = @"";
    self.userEmail = @"";
    self.userDisplayName = @"";
    NSUserDefaults *d = [NSUserDefaults standardUserDefaults];
    [d removeObjectForKey:kDevUserId];
    [d removeObjectForKey:kDevEmail];
    [d removeObjectForKey:kDevDisplayName];
    [d removeObjectForKey:kAccessToken];
    [d removeObjectForKey:kUserEmail];
    [d removeObjectForKey:kUserDisplayName];
    [d synchronize];
}

- (BOOL)isLoggedIn {
    if ([self.authMode isEqualToString:@"supabase"]) {
        return self.accessToken.length > 0;
    }
    return self.devUserId.length > 0;
}

- (NSDictionary *)authHeaders {
    if ([self.authMode isEqualToString:@"supabase"]) {
        if (self.accessToken.length > 0) {
            return @{@"Authorization": [NSString stringWithFormat:@"Bearer %@", self.accessToken]};
        }
        return @{};
    }
    if (self.devUserId.length > 0) {
        return @{
            @"x-dev-user-id": self.devUserId,
            @"x-dev-user-email": self.devEmail.length ? self.devEmail : @"dev@local"
        };
    }
    return @{};
}

- (NSString *)normalizedServerURL {
    NSString *url = [self.serverURL stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
    if (url.length == 0) url = @"http://localhost:3000/api";
    while ([url hasSuffix:@"/"]) {
        url = [url substringToIndex:url.length - 1];
    }
    return url;
}

@end
