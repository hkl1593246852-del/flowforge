#import <UIKit/UIKit.h>

NS_ASSUME_NONNULL_BEGIN

@interface NodePackageFormViewController : UIViewController

@property (nonatomic, copy) void (^onCreated)(void);

@end

NS_ASSUME_NONNULL_END
