#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

@interface FFSession : NSObject

@property (nonatomic, copy) NSString *serverURL;
@property (nonatomic, copy) NSString *authMode;       // "dev" | "supabase"
@property (nonatomic, copy) NSString *devUserId;
@property (nonatomic, copy) NSString *devEmail;
@property (nonatomic, copy) NSString *devDisplayName;
@property (nonatomic, copy) NSString *supabaseURL;
@property (nonatomic, copy) NSString *supabaseAnonKey;
@property (nonatomic, copy) NSString *accessToken;
@property (nonatomic, copy) NSString *userEmail;
@property (nonatomic, copy) NSString *userDisplayName;

+ (instancetype)shared;
- (BOOL)isLoggedIn;
- (void)save;
- (void)clear;
- (NSDictionary *)authHeaders;
- (NSString *)normalizedServerURL;

@end

NS_ASSUME_NONNULL_END
