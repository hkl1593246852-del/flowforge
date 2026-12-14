#import <UIKit/UIKit.h>

NS_ASSUME_NONNULL_BEGIN

@interface FFCanvasView : UIView

@property (nonatomic, copy) NSDictionary *definitions;
@property (nonatomic, copy) void (^onChange)(void);
@property (nonatomic, copy) void (^onSelectionChange)(NSString * _Nullable selectedNodeId);
@property (nonatomic, copy) void (^onMessage)(NSString *message);
@property (nonatomic, copy, readonly) NSString * _Nullable selectedNodeId;

- (instancetype)initWithFrame:(CGRect)frame;
- (void)setDefinitionsMap:(NSDictionary *)definitions;
- (void)loadGraph:(NSDictionary *)graph;
- (NSDictionary *)graphDictionary;
- (NSString *)addNodeWithDefinitionId:(NSString *)definitionId;
- (void)deleteSelectedNode;
- (NSDictionary *)selectedNode;
- (void)updateSelectedNodeLabel:(NSString *)label;
- (void)updateSelectedNodeParamKey:(NSString *)key value:(id _Nullable)value;
- (void)resetStatuses;
- (void)setStatus:(nullable NSString *)status forNodeId:(NSString *)nodeId;
- (void)selectNodeWithId:(nullable NSString *)nodeId;

@end

NS_ASSUME_NONNULL_END
