#import <Foundation/Foundation.h>
#import <UIKit/UIKit.h>
#import "FFSSEConnection.h"

NS_ASSUME_NONNULL_BEGIN

typedef void (^FFAPICompletion)(id _Nullable json, NSError * _Nullable error);

@interface FFAPIClient : NSObject

+ (instancetype)shared;

- (NSDictionary *)authHeaders;
- (NSURLSessionDataTask *)request:(NSString *)method
                             path:(NSString *)path
                             body:(id _Nullable)body
                       completion:(FFAPICompletion)completion;

// Auth / session
- (void)healthWithCompletion:(FFAPICompletion)completion;
- (void)updateMeWithDisplayName:(NSString *)displayName completion:(FFAPICompletion)completion;
- (void)supabaseSignInWithEmail:(NSString *)email password:(NSString *)password completion:(FFAPICompletion)completion;
- (void)supabaseSignUpWithEmail:(NSString *)email password:(NSString *)password name:(NSString *)name completion:(FFAPICompletion)completion;

// Nodes
- (void)listNodesWithCompletion:(FFAPICompletion)completion;

// Workflows
- (void)listWorkflowsWithCompletion:(FFAPICompletion)completion;
- (void)createWorkflowWithTitle:(NSString *)title completion:(FFAPICompletion)completion;
- (void)getWorkflow:(NSString *)workflowId completion:(FFAPICompletion)completion;
- (void)updateWorkflow:(NSString *)workflowId patch:(NSDictionary *)patch completion:(FFAPICompletion)completion;
- (void)deleteWorkflow:(NSString *)workflowId completion:(FFAPICompletion)completion;
- (void)validateWorkflow:(NSString *)workflowId completion:(FFAPICompletion)completion;
- (void)createRunForWorkflow:(NSString *)workflowId inputs:(NSDictionary *_Nullable)inputs completion:(FFAPICompletion)completion;
- (void)getRun:(NSString *)runId completion:(FFAPICompletion)completion;
- (void)cancelRun:(NSString *)runId completion:(FFAPICompletion)completion;
- (FFSSEConnection *)streamRunEvents:(NSString *)runId
                             onEvent:(void (^)(NSDictionary *event))onEvent
                             onError:(void (^)(NSError *error))onError
                          onComplete:(void (^)(void))onComplete;

// Custom node packages
- (void)listNodePackagesWithCompletion:(FFAPICompletion)completion;
- (void)createNodePackage:(NSDictionary *)dto completion:(FFAPICompletion)completion;
- (void)publishNodePackage:(NSString *)packageId completion:(FFAPICompletion)completion;
- (void)disableNodePackage:(NSString *)packageId completion:(FFAPICompletion)completion;
- (void)deleteNodePackage:(NSString *)packageId completion:(FFAPICompletion)completion;

// Agent
- (void)createAgentSessionWithWorkflowId:(NSString *_Nullable)workflowId completion:(FFAPICompletion)completion;
- (void)sendAgentMessage:(NSString *)sessionId
                 content:(NSString *)content
            currentGraph:(NSDictionary *_Nullable)graph
              workflowId:(NSString *_Nullable)workflowId
              completion:(FFAPICompletion)completion;

// Apps
- (void)listAppsWithQuery:(NSString *_Nullable)query category:(NSString *_Nullable)category completion:(FFAPICompletion)completion;
- (void)getApp:(NSString *)slug completion:(FFAPICompletion)completion;
- (void)createApp:(NSDictionary *)dto completion:(FFAPICompletion)completion;
- (void)publishApp:(NSString *)appId completion:(FFAPICompletion)completion;
- (void)unpublishApp:(NSString *)appId completion:(FFAPICompletion)completion;
- (void)runApp:(NSString *)slug inputs:(NSDictionary *)inputs completion:(FFAPICompletion)completion;
- (void)listAppRuns:(NSString *)slug completion:(FFAPICompletion)completion;
- (void)remixApp:(NSString *)slug completion:(FFAPICompletion)completion;

@end

NS_ASSUME_NONNULL_END
