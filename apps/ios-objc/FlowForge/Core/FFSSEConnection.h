#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

@interface FFSSEConnection : NSObject

@property (nonatomic, copy) void (^onEvent)(NSDictionary *event);
@property (nonatomic, copy) void (^onError)(NSError *error);
@property (nonatomic, copy) void (^onComplete)(void);

- (instancetype)initWithURL:(NSURL *)url headers:(NSDictionary *)headers;
- (void)start;
- (void)cancel;

@end

NS_ASSUME_NONNULL_END
