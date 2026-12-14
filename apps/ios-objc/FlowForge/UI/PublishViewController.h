#import <UIKit/UIKit.h>

NS_ASSUME_NONNULL_BEGIN

@interface PublishViewController : UIViewController

- (instancetype)initWithWorkflowId:(NSString *)workflowId
                      defaultTitle:(NSString *)title
                defaultDescription:(NSString *)description
                       onPublished:(void (^)(NSDictionary *app))onPublished;

@end

NS_ASSUME_NONNULL_END
