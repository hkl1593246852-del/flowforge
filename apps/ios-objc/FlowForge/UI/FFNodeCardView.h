#import <UIKit/UIKit.h>

NS_ASSUME_NONNULL_BEGIN

typedef void (^FFPortTapBlock)(NSString *nodeId, NSString *portName, BOOL isOutput);

@interface FFNodeCardView : UIView <UIGestureRecognizerDelegate>

@property (nonatomic, copy, readonly) NSString *nodeId;
@property (nonatomic, copy, readonly) NSString *definitionId;
@property (nonatomic, strong, readonly) NSDictionary *inputButtons;
@property (nonatomic, strong, readonly) NSDictionary *outputButtons;
@property (nonatomic, copy) FFPortTapBlock onPortTap;

- (instancetype)initWithNode:(NSDictionary *)node definition:(NSDictionary *)definition;
- (void)updateTitle:(NSString *)title;
- (void)setStatus:(nullable NSString *)status;
- (void)setSelectedAppearance:(BOOL)selected;
- (void)highlightOutputPort:(nullable NSString *)portName;
- (CGPoint)portCenterForPort:(NSString *)portName isOutput:(BOOL)isOutput;

+ (CGFloat)cardWidth;
+ (CGFloat)cardHeightForDefinition:(NSDictionary *)definition;

@end

NS_ASSUME_NONNULL_END
