#import <UIKit/UIKit.h>

NS_ASSUME_NONNULL_BEGIN

@interface NodeLibraryViewController : UIViewController

- (instancetype)initWithDefinitions:(NSArray *)definitions onSelect:(void (^)(NSDictionary *definition))onSelect;

@end

NS_ASSUME_NONNULL_END
