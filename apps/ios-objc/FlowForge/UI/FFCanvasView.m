#import "FFCanvasView.h"
#import "FFNodeCardView.h"
#import "Core/FFUtils.h"

@interface FFCanvasView () <UIGestureRecognizerDelegate>
@property (nonatomic, strong) NSMutableArray *nodes;
@property (nonatomic, strong) NSMutableArray *edges;
@property (nonatomic, strong) NSMutableDictionary *nodeViews;
@property (nonatomic, strong) NSMutableArray *edgeLayers;
@property (nonatomic, strong) NSMutableDictionary *statuses;
@property (nonatomic, copy) NSString *selectedNodeId;
@property (nonatomic, strong) NSDictionary *connectingSource;
@property (nonatomic, copy) NSString *draggingNodeId;
@property (nonatomic, assign) CGPoint dragStartCenter;
@end

@implementation FFCanvasView

- (instancetype)initWithFrame:(CGRect)frame {
    self = [super initWithFrame:frame];
    if (self) {
        _nodes = [NSMutableArray array];
        _edges = [NSMutableArray array];
        _nodeViews = [NSMutableDictionary dictionary];
        _edgeLayers = [NSMutableArray array];
        _statuses = [NSMutableDictionary dictionary];
        _definitions = @{};
        self.backgroundColor = FFHexColor(0x080d18);

        UITapGestureRecognizer *bgTap = [[UITapGestureRecognizer alloc] initWithTarget:self action:@selector(backgroundTapped:)];
        bgTap.delegate = self;
        [self addGestureRecognizer:bgTap];
    }
    return self;
}

- (BOOL)gestureRecognizer:(UIGestureRecognizer *)gestureRecognizer shouldReceiveTouch:(UITouch *)touch {
    return touch.view == self;
}

- (NSDictionary *)placeholderDefinition {
    return @{
        @"id": @"unknown",
        @"title": @"未知节点",
        @"category": @"output",
        @"inputs": @[],
        @"outputs": @[],
        @"params": @[]
    };
}

- (void)setDefinitionsMap:(NSDictionary *)definitions {
    self.definitions = definitions ?: @{};
    [self rebuildNodeViews];
}

- (void)loadGraph:(NSDictionary *)graph {
    NSMutableArray *nodes = [NSMutableArray array];
    for (id rawNode in FFArr(graph[@"nodes"])) {
        if (![rawNode isKindOfClass:[NSDictionary class]]) continue;
        NSMutableDictionary *node = [rawNode mutableCopy];
        NSDictionary *pos = FFDict(node[@"position"]);
        node[@"position"] = [@{
            @"x": @([pos[@"x"] doubleValue]),
            @"y": @([pos[@"y"] doubleValue])
        } mutableCopy];
        NSDictionary *params = FFDict(node[@"params"]);
        node[@"params"] = [params mutableCopy];
        [nodes addObject:node];
    }
    NSMutableArray *edges = [NSMutableArray array];
    for (id rawEdge in FFArr(graph[@"edges"])) {
        if (![rawEdge isKindOfClass:[NSDictionary class]]) continue;
        [edges addObject:[rawEdge mutableCopy]];
    }
    self.nodes = nodes;
    self.edges = edges;
    self.connectingSource = nil;
    self.selectedNodeId = nil;
    [self.statuses removeAllObjects];
    [self rebuildNodeViews];
    if (self.onSelectionChange) self.onSelectionChange(nil);
}

- (void)rebuildNodeViews {
    for (UIView *v in self.nodeViews.allValues) {
        [v removeFromSuperview];
    }
    [self.nodeViews removeAllObjects];
    for (NSDictionary *node in self.nodes) {
        [self createNodeViewForNode:node];
    }
    [self redrawEdges];
    if (self.selectedNodeId) {
        [self selectNodeWithId:self.selectedNodeId];
    }
}

- (void)createNodeViewForNode:(NSDictionary *)node {
    NSString *nodeId = FFStr(node[@"id"]);
    if (nodeId.length == 0) return;
    NSString *definitionId = FFStr(node[@"definitionId"]);
    NSDictionary *def = self.definitions[definitionId];
    if (![def isKindOfClass:[NSDictionary class]]) def = [self placeholderDefinition];

    FFNodeCardView *card = [[FFNodeCardView alloc] initWithNode:node definition:def];
    NSDictionary *pos = FFDict(node[@"position"]);
    card.frame = CGRectMake([pos[@"x"] doubleValue], [pos[@"y"] doubleValue], card.frame.size.width, card.frame.size.height);
    card.accessibilityIdentifier = nodeId;

    UIPanGestureRecognizer *pan = [[UIPanGestureRecognizer alloc] initWithTarget:self action:@selector(handlePan:)];
    pan.delegate = card;
    [card addGestureRecognizer:pan];
    UITapGestureRecognizer *tap = [[UITapGestureRecognizer alloc] initWithTarget:self action:@selector(handleCardTap:)];
    tap.delegate = card;
    [card addGestureRecognizer:tap];

    __weak typeof(self) weakSelf = self;
    card.onPortTap = ^(NSString *nId, NSString *portName, BOOL isOutput) {
        [weakSelf handlePortTapFromNode:nId port:portName isOutput:isOutput];
    };

    NSString *status = self.statuses[nodeId];
    if (status.length > 0) [card setStatus:status];

    self.nodeViews[nodeId] = card;
    [self addSubview:card];
}

- (NSDictionary *)nodeWithId:(NSString *)nodeId {
    for (NSDictionary *node in self.nodes) {
        if ([FFStr(node[@"id"]) isEqualToString:nodeId]) return node;
    }
    return nil;
}

- (NSDictionary *)graphDictionary {
    return @{
        @"nodes": [self.nodes copy],
        @"edges": [self.edges copy]
    };
}

- (NSDictionary *)defaultParamsForDefinition:(NSDictionary *)def {
    NSMutableDictionary *params = [NSMutableDictionary dictionary];
    for (NSDictionary *p in FFArr(def[@"params"])) {
        if (![p isKindOfClass:[NSDictionary class]]) continue;
        NSString *key = FFStr(p[@"key"]);
        id defVal = p[@"default"];
        if (key.length > 0 && defVal != nil && defVal != [NSNull null]) {
            params[key] = defVal;
        }
    }
    return params;
}

- (NSString *)addNodeWithDefinitionId:(NSString *)definitionId {
    NSDictionary *def = self.definitions[definitionId];
    if (![def isKindOfClass:[NSDictionary class]]) {
        if (self.onMessage) self.onMessage([NSString stringWithFormat:@"节点定义不存在：%@", definitionId]);
        return nil;
    }
    NSInteger count = self.nodes.count;
    CGFloat x = 60 + (count % 3) * 260;
    CGFloat y = 60 + (count / 3) * 170;
    NSString *nodeId = FFNewId(@"n");
    NSMutableDictionary *node = [NSMutableDictionary dictionary];
    node[@"id"] = nodeId;
    node[@"definitionId"] = definitionId;
    node[@"position"] = [@{@"x": @(x), @"y": @(y)} mutableCopy];
    node[@"params"] = [[self defaultParamsForDefinition:def] mutableCopy];
    [self.nodes addObject:node];
    [self createNodeViewForNode:node];
    [self selectNodeWithId:nodeId];
    [self redrawEdges];
    if (self.onChange) self.onChange();
    return nodeId;
}

- (void)deleteSelectedNode {
    if (self.selectedNodeId.length == 0) return;
    NSString *nodeId = self.selectedNodeId;
    NSMutableArray *remainingEdges = [NSMutableArray array];
    for (NSDictionary *edge in self.edges) {
        if ([FFStr(edge[@"source"]) isEqualToString:nodeId] || [FFStr(edge[@"target"]) isEqualToString:nodeId]) continue;
        [remainingEdges addObject:edge];
    }
    self.edges = remainingEdges;
    NSMutableArray *remainingNodes = [NSMutableArray array];
    for (NSDictionary *node in self.nodes) {
        if ([FFStr(node[@"id"]) isEqualToString:nodeId]) continue;
        [remainingNodes addObject:node];
    }
    self.nodes = remainingNodes;
    FFNodeCardView *card = self.nodeViews[nodeId];
    [card removeFromSuperview];
    [self.nodeViews removeObjectForKey:nodeId];
    [self.statuses removeObjectForKey:nodeId];
    self.selectedNodeId = nil;
    self.connectingSource = nil;
    [self redrawEdges];
    if (self.onSelectionChange) self.onSelectionChange(nil);
    if (self.onChange) self.onChange();
}

- (NSDictionary *)selectedNode {
    if (self.selectedNodeId.length == 0) return nil;
    return [self nodeWithId:self.selectedNodeId];
}

- (void)updateSelectedNodeLabel:(NSString *)label {
    if (self.selectedNodeId.length == 0) return;
    NSDictionary *node = [self nodeWithId:self.selectedNodeId];
    if (!node) return;
    NSMutableDictionary *mutableNode = (NSMutableDictionary *)node;
    if (label.length > 0) mutableNode[@"label"] = label;
    else [mutableNode removeObjectForKey:@"label"];
    FFNodeCardView *card = self.nodeViews[self.selectedNodeId];
    [card updateTitle:label];
    if (self.onChange) self.onChange();
}

- (void)updateSelectedNodeParamKey:(NSString *)key value:(id)value {
    if (self.selectedNodeId.length == 0 || key.length == 0) return;
    NSDictionary *node = [self nodeWithId:self.selectedNodeId];
    if (!node) return;
    NSMutableDictionary *mutableNode = (NSMutableDictionary *)node;
    NSMutableDictionary *params = [mutableNode[@"params"] mutableCopy];
    if (!params) params = [NSMutableDictionary dictionary];
    if (value == nil || value == [NSNull null]) {
        [params removeObjectForKey:key];
    } else {
        params[key] = value;
    }
    mutableNode[@"params"] = params;
    if (self.onChange) self.onChange();
}

- (void)resetStatuses {
    [self.statuses removeAllObjects];
    for (FFNodeCardView *card in self.nodeViews.allValues) {
        [card setStatus:nil];
    }
}

- (void)setStatus:(NSString *)status forNodeId:(NSString *)nodeId {
    if (nodeId.length == 0) return;
    if (status.length > 0) self.statuses[nodeId] = status;
    else [self.statuses removeObjectForKey:nodeId];
    FFNodeCardView *card = self.nodeViews[nodeId];
    if (card) {
        [card setStatus:status];
        if ([nodeId isEqualToString:self.selectedNodeId]) {
            [card setSelectedAppearance:YES];
        }
    }
}

- (void)selectNodeWithId:(NSString *)nodeId {
    self.selectedNodeId = nodeId;
    for (NSString *key in self.nodeViews) {
        FFNodeCardView *card = self.nodeViews[key];
        [card setSelectedAppearance:[key isEqualToString:nodeId]];
    }
    if (nodeId.length > 0) {
        FFNodeCardView *card = self.nodeViews[nodeId];
        if (card) [self bringSubviewToFront:card];
    }
    [self redrawEdges];
    if (self.onSelectionChange) self.onSelectionChange(nodeId);
}

- (void)backgroundTapped:(UITapGestureRecognizer *)tap {
    if (self.connectingSource) {
        self.connectingSource = nil;
        [self clearConnectingHighlights];
        if (self.onMessage) self.onMessage(@"已取消连线");
    }
    [self selectNodeWithId:nil];
}

- (void)handleCardTap:(UITapGestureRecognizer *)tap {
    FFNodeCardView *card = (FFNodeCardView *)tap.view;
    if (![card isKindOfClass:[FFNodeCardView class]]) return;
    [self selectNodeWithId:card.nodeId];
}

- (void)handlePan:(UIPanGestureRecognizer *)gesture {
    FFNodeCardView *card = (FFNodeCardView *)gesture.view;
    if (![card isKindOfClass:[FFNodeCardView class]]) return;
    if (gesture.state == UIGestureRecognizerStateBegan) {
        self.draggingNodeId = card.nodeId;
        self.dragStartCenter = card.center;
        if (![self.selectedNodeId isEqualToString:card.nodeId]) {
            [self selectNodeWithId:card.nodeId];
        }
    } else if (gesture.state == UIGestureRecognizerStateChanged) {
        CGPoint translation = [gesture translationInView:self];
        CGPoint newCenter = CGPointMake(self.dragStartCenter.x + translation.x, self.dragStartCenter.y + translation.y);
        CGSize size = card.bounds.size;
        newCenter.x = MAX(size.width / 2.0, newCenter.x);
        newCenter.y = MAX(size.height / 2.0, newCenter.y);
        card.center = newCenter;
        NSDictionary *node = [self nodeWithId:card.nodeId];
        if (node) {
            NSMutableDictionary *mutableNode = (NSMutableDictionary *)node;
            mutableNode[@"position"] = [@{
                @"x": @(round(card.frame.origin.x)),
                @"y": @(round(card.frame.origin.y))
            } mutableCopy];
        }
        [self redrawEdges];
    } else if (gesture.state == UIGestureRecognizerStateEnded || gesture.state == UIGestureRecognizerStateCancelled) {
        if (self.draggingNodeId) {
            NSDictionary *node = [self nodeWithId:self.draggingNodeId];
            FFNodeCardView *dragged = self.nodeViews[self.draggingNodeId];
            if (node && dragged) {
                NSMutableDictionary *mutableNode = (NSMutableDictionary *)node;
                mutableNode[@"position"] = [@{
                    @"x": @(round(dragged.frame.origin.x)),
                    @"y": @(round(dragged.frame.origin.y))
                } mutableCopy];
            }
            if (self.onChange) self.onChange();
        }
        self.draggingNodeId = nil;
    }
}

- (void)clearConnectingHighlights {
    for (FFNodeCardView *card in self.nodeViews.allValues) {
        [card highlightOutputPort:nil];
    }
}

- (NSDictionary *)portWithName:(NSString *)name inArray:(NSArray *)ports {
    for (NSDictionary *p in ports) {
        if ([p isKindOfClass:[NSDictionary class]] && [FFStr(p[@"name"]) isEqualToString:name]) return p;
    }
    return nil;
}

- (BOOL)typesCompatible:(NSString *)sourceType targetType:(NSString *)targetType {
    if ([sourceType isEqualToString:@"any"] || [targetType isEqualToString:@"any"]) return YES;
    return [sourceType isEqualToString:targetType];
}

- (NSString *)validateConnectionFrom:(NSString *)sourceNodeId port:(NSString *)sourcePort to:(NSString *)targetNodeId port:(NSString *)targetPort {
    if ([sourceNodeId isEqualToString:targetNodeId]) return @"不能将节点连接到自身";
    NSDictionary *sourceNode = [self nodeWithId:sourceNodeId];
    NSDictionary *targetNode = [self nodeWithId:targetNodeId];
    if (!sourceNode || !targetNode) return @"节点不存在";
    NSDictionary *sourceDef = self.definitions[FFStr(sourceNode[@"definitionId"])];
    NSDictionary *targetDef = self.definitions[FFStr(targetNode[@"definitionId"])];
    if (![sourceDef isKindOfClass:[NSDictionary class]] || ![targetDef isKindOfClass:[NSDictionary class]]) return @"节点定义不存在";
    NSDictionary *outPort = [self portWithName:sourcePort inArray:FFArr(sourceDef[@"outputs"])];
    NSDictionary *inPort = [self portWithName:targetPort inArray:FFArr(targetDef[@"inputs"])];
    if (!outPort) return @"输出端口不存在";
    if (!inPort) return @"输入端口不存在";
    NSString *outType = FFStr(outPort[@"type"]);
    NSString *inType = FFStr(inPort[@"type"]);
    if (![self typesCompatible:outType targetType:inType]) {
        return [NSString stringWithFormat:@"端口类型不兼容：%@ → %@", outType, inType];
    }
    NSMutableDictionary *adjacency = [NSMutableDictionary dictionary];
    for (NSDictionary *edge in self.edges) {
        NSString *s = FFStr(edge[@"source"]);
        NSString *t = FFStr(edge[@"target"]);
        NSMutableArray *list = adjacency[s];
        if (!list) {
            list = [NSMutableArray array];
            adjacency[s] = list;
        }
        [list addObject:t];
    }
    NSMutableArray *stack = [NSMutableArray arrayWithObject:targetNodeId];
    NSMutableSet *seen = [NSMutableSet set];
    while (stack.count > 0) {
        NSString *cur = stack.lastObject;
        [stack removeLastObject];
        if ([cur isEqualToString:sourceNodeId]) return @"不能形成循环依赖";
        if ([seen containsObject:cur]) continue;
        [seen addObject:cur];
        for (NSString *next in adjacency[cur] ?: @[]) {
            [stack addObject:next];
        }
    }
    return nil;
}

- (void)handlePortTapFromNode:(NSString *)nodeId port:(NSString *)portName isOutput:(BOOL)isOutput {
    if (isOutput) {
        NSDictionary *current = self.connectingSource;
        if (current && [FFStr(current[@"nodeId"]) isEqualToString:nodeId] && [FFStr(current[@"port"]) isEqualToString:portName]) {
            self.connectingSource = nil;
            [self clearConnectingHighlights];
            if (self.onMessage) self.onMessage(@"已取消连线");
            return;
        }
        self.connectingSource = @{@"nodeId": nodeId, @"port": portName};
        [self clearConnectingHighlights];
        FFNodeCardView *card = self.nodeViews[nodeId];
        [card highlightOutputPort:portName];
        if (self.onMessage) self.onMessage(@"请点击目标节点左侧的输入端口完成连线");
        return;
    }
    NSDictionary *source = self.connectingSource;
    if (!source) {
        if (self.onMessage) self.onMessage(@"请先点击上游节点右侧的输出圆点，再点击目标节点的输入端口");
        return;
    }
    NSString *sourceNodeId = FFStr(source[@"nodeId"]);
    NSString *sourcePort = FFStr(source[@"port"]);
    NSString *err = [self validateConnectionFrom:sourceNodeId port:sourcePort to:nodeId port:portName];
    if (err.length > 0) {
        if (self.onMessage) self.onMessage(err);
        return;
    }
    NSMutableArray *remainingEdges = [NSMutableArray array];
    for (NSDictionary *edge in self.edges) {
        if ([FFStr(edge[@"target"]) isEqualToString:nodeId] && [FFStr(edge[@"targetHandle"]) isEqualToString:portName]) continue;
        [remainingEdges addObject:edge];
    }
    self.edges = remainingEdges;
    [self.edges addObject:[@{
        @"id": FFNewId(@"e"),
        @"source": sourceNodeId,
        @"sourceHandle": sourcePort,
        @"target": nodeId,
        @"targetHandle": portName
    } mutableCopy]];
    self.connectingSource = nil;
    [self clearConnectingHighlights];
    [self redrawEdges];
    if (self.onChange) self.onChange();
    if (self.onMessage) self.onMessage(@"已连接");
}

- (void)redrawEdges {
    for (CALayer *layer in self.edgeLayers) {
        [layer removeFromSuperlayer];
    }
    [self.edgeLayers removeAllObjects];
    for (NSDictionary *edge in self.edges) {
        FFNodeCardView *sourceCard = self.nodeViews[FFStr(edge[@"source"])];
        FFNodeCardView *targetCard = self.nodeViews[FFStr(edge[@"target"])];
        if (!sourceCard || !targetCard) continue;
        CGPoint start = [sourceCard portCenterForPort:FFStr(edge[@"sourceHandle"]) isOutput:YES];
        CGPoint end = [targetCard portCenterForPort:FFStr(edge[@"targetHandle"]) isOutput:NO];
        UIBezierPath *path = [UIBezierPath bezierPath];
        [path moveToPoint:start];
        CGFloat dx = fabs(end.x - start.x);
        CGFloat ctrl = MAX(60.0, dx * 0.5);
        [path addCurveToPoint:end controlPoint1:CGPointMake(start.x + ctrl, start.y) controlPoint2:CGPointMake(end.x - ctrl, end.y)];
        CAShapeLayer *shape = [CAShapeLayer layer];
        shape.path = path.CGPath;
        shape.fillColor = UIColor.clearColor.CGColor;
        shape.strokeColor = FFHexColor(0x818cf8).CGColor;
        shape.lineWidth = 2;
        shape.lineCap = kCALineCapRound;
        [self.layer insertSublayer:shape atIndex:0];
        [self.edgeLayers addObject:shape];
    }
}

@end
