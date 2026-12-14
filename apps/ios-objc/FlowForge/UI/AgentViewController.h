#import <UIKit/UIKit.h>

NS_ASSUME_NONNULL_BEGIN

@interface AgentViewController : UIViewController

- (instancetype)initWithWorkflowId:(NSString *)workflowId
                      currentGraph:(NSDictionary *)graph
                           onApply:(void (^)(NSDictionary *graph))onApply;

@end

NS_ASSUME_NONNULL_END
