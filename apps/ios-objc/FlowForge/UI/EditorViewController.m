#import "EditorViewController.h"
#import "FFCanvasView.h"
#import "FFNodeCardView.h"
#import "NodeLibraryViewController.h"
#import "AgentViewController.h"
#import "PublishViewController.h"
#import "Core/FFAPIClient.h"
#import "Core/FFSSEConnection.h"
#import "Core/FFResultView.h"
#import "Core/FFUtils.h"

@interface EditorViewController () <UIScrollViewDelegate, UITextViewDelegate, UIGestureRecognizerDelegate>
@property (nonatomic, copy) NSString *workflowId;
@property (nonatomic, copy) NSString *workflowTitle;
@property (nonatomic, copy) NSString *workflowDescription;
@property (nonatomic, assign) BOOL dirty;
@property (nonatomic, assign) BOOL didSetInitialZoom;

@property (nonatomic, strong) NSArray *definitions;
@property (nonatomic, strong) NSDictionary *definitionsMap;

@property (nonatomic, strong) UIScrollView *toolbarScrollView;
@property (nonatomic, strong) UIScrollView *canvasScrollView;
@property (nonatomic, strong) FFCanvasView *canvas;
@property (nonatomic, strong) UIView *bottomPanel;
@property (nonatomic, strong) UISegmentedControl *panelSegment;
@property (nonatomic, strong) UIScrollView *panelScrollView;
@property (nonatomic, strong) UILabel *toastLabel;
@property (nonatomic, strong) NSLayoutConstraint *toastBottomConstraint;

@property (nonatomic, copy) NSString *runId;
@property (nonatomic, copy) NSString *runStatus;
@property (nonatomic, copy) NSString *runError;
@property (nonatomic, copy) NSString *progressText;
@property (nonatomic, strong) FFSSEConnection *sse;
@property (nonatomic, strong) NSArray *runResults;
@property (nonatomic, strong) NSMutableArray *runLogs;
@property (nonatomic, assign) BOOL resultsDirty;

@property (nonatomic, weak) UILabel *runStatusLabel;
@property (nonatomic, weak) UILabel *runErrorLabel;
@property (nonatomic, weak) UITextView *runLogTextView;
@property (nonatomic, weak) UIButton *runCancelButton;
@property (nonatomic, strong) FFResultView *resultsView;

@property (nonatomic, strong) NSDictionary *enumOptionsMap;
@property (nonatomic, strong) NSDictionary *paramTypesMap;
@end

@implementation EditorViewController

- (instancetype)initWithWorkflowId:(NSString *)workflowId {
    self = [super initWithNibName:nil bundle:nil];
    if (self) {
        _workflowId = [workflowId copy];
        _workflowTitle = @"工作流";
        _workflowDescription = @"";
        _definitions = @[];
        _definitionsMap = @{};
        _runLogs = [NSMutableArray array];
        _runResults = @[];
        _enumOptionsMap = @{};
        _paramTypesMap = @{};
        self.hidesBottomBarWhenPushed = YES;
    }
    return self;
}

- (void)viewDidLoad {
    [super viewDidLoad];
    self.view.backgroundColor = FFHexColor(0x070b14);
    self.navigationItem.hidesBackButton = NO;

    [self setupToolbar];
    [self setupCanvas];
    [self setupBottomPanel];
    [self setupToast];

    __weak typeof(self) weakSelf = self;
    self.canvas.onChange = ^{
        __strong typeof(weakSelf) strongSelf = weakSelf;
        if (!strongSelf) return;
        strongSelf.dirty = YES;
    };
    self.canvas.onSelectionChange = ^(NSString *selectedNodeId) {
        __strong typeof(weakSelf) strongSelf = weakSelf;
        if (!strongSelf) return;
        strongSelf.panelSegment.selectedSegmentIndex = 0;
        [strongSelf rebuildPanel];
    };
    self.canvas.onMessage = ^(NSString *message) {
        __strong typeof(weakSelf) strongSelf = weakSelf;
        [strongSelf showToast:message];
    };

    [self loadWorkflow];
}

- (void)viewWillAppear:(BOOL)animated {
    [super viewWillAppear:animated];
    self.navigationController.navigationBarHidden = NO;
}

- (void)viewDidAppear:(BOOL)animated {
    [super viewDidAppear:animated];
    if (!self.didSetInitialZoom && self.canvasScrollView.bounds.size.width > 0) {
        self.didSetInitialZoom = YES;
        self.canvasScrollView.zoomScale = 0.55;
    }
}

- (void)dealloc {
    [self.sse cancel];
}

// ============ Layout ============

- (void)setupToolbar {
    UIScrollView *scroll = [[UIScrollView alloc] init];
    scroll.showsHorizontalScrollIndicator = NO;
    scroll.translatesAutoresizingMaskIntoConstraints = NO;
    [self.view addSubview:scroll];

    UIStackView *stack = [[UIStackView alloc] init];
    stack.axis = UILayoutConstraintAxisHorizontal;
    stack.spacing = 8;
    stack.translatesAutoresizingMaskIntoConstraints = NO;
    [scroll addSubview:stack];

    [NSLayoutConstraint activateConstraints:@[
        [scroll.topAnchor constraintEqualToAnchor:self.view.safeAreaLayoutGuide.topAnchor],
        [scroll.leadingAnchor constraintEqualToAnchor:self.view.leadingAnchor],
        [scroll.trailingAnchor constraintEqualToAnchor:self.view.trailingAnchor],
        [scroll.heightAnchor constraintEqualToConstant:46],
        [stack.leadingAnchor constraintEqualToAnchor:scroll.contentLayoutGuide.leadingAnchor constant:10],
        [stack.trailingAnchor constraintEqualToAnchor:scroll.contentLayoutGuide.trailingAnchor constant:-10],
        [stack.topAnchor constraintEqualToAnchor:scroll.contentLayoutGuide.topAnchor constant:6],
        [stack.bottomAnchor constraintEqualToAnchor:scroll.contentLayoutGuide.bottomAnchor constant:-6],
        [stack.heightAnchor constraintEqualToAnchor:scroll.frameLayoutGuide.heightAnchor constant:-12]
    ]];

    NSArray *titles = @[@"节点库", @"示例", @"保存", @"校验", @"▶ 运行", @"✨ AI 编排", @"发布为应用"];
    NSArray *styles = @[@"secondary", @"ghost", @"secondary", @"secondary", @"primary", @"secondary", @"secondary"];
    NSArray *actionNames = @[@"libraryTapped", @"demoTapped", @"saveTapped", @"validateTapped", @"runTapped", @"agentTapped", @"publishTapped"];
    for (NSUInteger i = 0; i < titles.count; i++) {
        UIButton *btn = [FFUtils buttonWithTitle:titles[i] style:styles[i]];
        btn.titleLabel.font = [UIFont systemFontOfSize:13 weight:UIFontWeightSemibold];
        SEL action = NSSelectorFromString(actionNames[i]);
        [btn addTarget:self action:action forControlEvents:UIControlEventTouchUpInside];
        [stack addArrangedSubview:btn];
    }
    self.toolbarScrollView = scroll;
}

- (void)setupCanvas {
    self.canvasScrollView = [[UIScrollView alloc] init];
    self.canvasScrollView.translatesAutoresizingMaskIntoConstraints = NO;
    self.canvasScrollView.backgroundColor = FFHexColor(0x080d18);
    self.canvasScrollView.minimumZoomScale = 0.35;
    self.canvasScrollView.maximumZoomScale = 1.5;
    self.canvasScrollView.showsHorizontalScrollIndicator = NO;
    self.canvasScrollView.showsVerticalScrollIndicator = NO;
    self.canvasScrollView.delegate = self;
    self.canvasScrollView.panGestureRecognizer.delegate = self;
    [self.view addSubview:self.canvasScrollView];

    CGSize canvasSize = CGSizeMake(1600, 1100);
    self.canvas = [[FFCanvasView alloc] initWithFrame:CGRectMake(0, 0, canvasSize.width, canvasSize.height)];
    self.canvasScrollView.contentSize = canvasSize;
    [self.canvasScrollView addSubview:self.canvas];
}

- (void)setupBottomPanel {
    self.bottomPanel = [[UIView alloc] init];
    self.bottomPanel.backgroundColor = FFHexColor(0x0d1424);
    self.bottomPanel.translatesAutoresizingMaskIntoConstraints = NO;
    self.bottomPanel.layer.borderWidth = 1;
    self.bottomPanel.layer.borderColor = FFHexColor(0x1e2a44).CGColor;
    [self.view addSubview:self.bottomPanel];

    self.panelSegment = [[UISegmentedControl alloc] initWithItems:@[@"属性", @"运行"]];
    self.panelSegment.selectedSegmentIndex = 0;
    self.panelSegment.translatesAutoresizingMaskIntoConstraints = NO;
    [self.panelSegment addTarget:self action:@selector(segmentChanged) forControlEvents:UIControlEventValueChanged];
    [self.bottomPanel addSubview:self.panelSegment];

    self.panelScrollView = [[UIScrollView alloc] init];
    self.panelScrollView.translatesAutoresizingMaskIntoConstraints = NO;
    self.panelScrollView.keyboardDismissMode = UIScrollViewKeyboardDismissModeOnDrag;
    [self.bottomPanel addSubview:self.panelScrollView];

    [NSLayoutConstraint activateConstraints:@[
        [self.bottomPanel.leadingAnchor constraintEqualToAnchor:self.view.leadingAnchor],
        [self.bottomPanel.trailingAnchor constraintEqualToAnchor:self.view.trailingAnchor],
        [self.bottomPanel.bottomAnchor constraintEqualToAnchor:self.view.safeAreaLayoutGuide.bottomAnchor],
        [self.bottomPanel.heightAnchor constraintEqualToConstant:270],
        [self.panelSegment.topAnchor constraintEqualToAnchor:self.bottomPanel.topAnchor constant:8],
        [self.panelSegment.leadingAnchor constraintEqualToAnchor:self.bottomPanel.leadingAnchor constant:12],
        [self.panelSegment.trailingAnchor constraintEqualToAnchor:self.bottomPanel.trailingAnchor constant:-12],
        [self.panelScrollView.topAnchor constraintEqualToAnchor:self.panelSegment.bottomAnchor constant:6],
        [self.panelScrollView.leadingAnchor constraintEqualToAnchor:self.bottomPanel.leadingAnchor],
        [self.panelScrollView.trailingAnchor constraintEqualToAnchor:self.bottomPanel.trailingAnchor],
        [self.panelScrollView.bottomAnchor constraintEqualToAnchor:self.bottomPanel.bottomAnchor]
    ]];

    [NSLayoutConstraint activateConstraints:@[
        [self.toolbarScrollView.bottomAnchor constraintEqualToAnchor:self.canvasScrollView.topAnchor],
        [self.canvasScrollView.leadingAnchor constraintEqualToAnchor:self.view.leadingAnchor],
        [self.canvasScrollView.trailingAnchor constraintEqualToAnchor:self.view.trailingAnchor],
        [self.canvasScrollView.bottomAnchor constraintEqualToAnchor:self.bottomPanel.topAnchor]
    ]];
}

- (void)setupToast {
    self.toastLabel = [[UILabel alloc] init];
    self.toastLabel.backgroundColor = [FFHexColor(0x1b2742) colorWithAlphaComponent:0.95];
    self.toastLabel.textColor = FFHexColor(0xe2e8f0);
    self.toastLabel.font = [UIFont systemFontOfSize:12.5 weight:UIFontWeightMedium];
    self.toastLabel.textAlignment = NSTextAlignmentCenter;
    self.toastLabel.numberOfLines = 2;
    self.toastLabel.layer.cornerRadius = 8;
    self.toastLabel.layer.masksToBounds = YES;
    self.toastLabel.layer.borderWidth = 1;
    self.toastLabel.layer.borderColor = FFHexColor(0x2c3c5e).CGColor;
    self.toastLabel.translatesAutoresizingMaskIntoConstraints = NO;
    self.toastLabel.hidden = YES;
    [self.view addSubview:self.toastLabel];
    [NSLayoutConstraint activateConstraints:@[
        [self.toastLabel.centerXAnchor constraintEqualToAnchor:self.view.centerXAnchor],
        [self.toastLabel.bottomAnchor constraintEqualToAnchor:self.bottomPanel.topAnchor constant:-10],
        [self.toastLabel.leadingAnchor constraintGreaterThanOrEqualToAnchor:self.view.leadingAnchor constant:20],
        [self.toastLabel.trailingAnchor constraintLessThanOrEqualToAnchor:self.view.trailingAnchor constant:-20],
        [self.toastLabel.heightAnchor constraintGreaterThanOrEqualToConstant:34]
    ]];
}

- (void)showToast:(NSString *)message {
    if (message.length == 0) return;
    self.toastLabel.text = [NSString stringWithFormat:@"  %@  ", message];
    self.toastLabel.hidden = NO;
    self.toastLabel.alpha = 1.0;
    [NSObject cancelPreviousPerformRequestsWithTarget:self selector:@selector(hideToast) object:nil];
    [self performSelector:@selector(hideToast) withObject:nil afterDelay:2.6];
}

- (void)hideToast {
    [UIView animateWithDuration:0.25 animations:^{
        self.toastLabel.alpha = 0;
    } completion:^(BOOL finished) {
        self.toastLabel.hidden = YES;
    }];
}

// ============ Data loading ============

- (void)loadWorkflow {
    __weak typeof(self) weakSelf = self;
    [[FFAPIClient shared] listNodesWithCompletion:^(id nodesJson, NSError *nodesError) {
        __strong typeof(weakSelf) strongSelf = weakSelf;
        if (!strongSelf) return;
        if (nodesError) {
            [FFUtils showAlertFrom:strongSelf title:@"加载节点失败" message:nodesError.localizedDescription];
            return;
        }
        NSArray *nodes = FFArr(FFDict(nodesJson)[@"nodes"]);
        [strongSelf applyDefinitions:nodes];
        [[FFAPIClient shared] getWorkflow:strongSelf.workflowId completion:^(id wfJson, NSError *error) {
            __strong typeof(weakSelf) strongSelf2 = weakSelf;
            if (!strongSelf2) return;
            if (error) {
                [FFUtils showAlertFrom:strongSelf2 title:@"加载工作流失败" message:error.localizedDescription];
                return;
            }
            NSDictionary *wf = FFDict(wfJson);
            strongSelf2.workflowTitle = FFStr(wf[@"title"]).length ? FFStr(wf[@"title"]) : @"未命名工作流";
            strongSelf2.workflowDescription = FFStr(wf[@"description"]);
            strongSelf2.navigationItem.title = strongSelf2.workflowTitle;
            strongSelf2.dirty = NO;
            [strongSelf2.canvas loadGraph:FFDict(wf[@"graph"])];
            [strongSelf2 rebuildPanel];
        }];
    }];
}

- (void)applyDefinitions:(NSArray *)definitions {
    self.definitions = definitions ?: @[];
    NSMutableDictionary *map = [NSMutableDictionary dictionary];
    for (NSDictionary *def in self.definitions) {
        if (![def isKindOfClass:[NSDictionary class]]) continue;
        NSString *defId = FFStr(def[@"id"]);
        if (defId.length > 0) map[defId] = def;
    }
    self.definitionsMap = [map copy];
    self.canvas.definitions = self.definitionsMap;
    [self.canvas setDefinitionsMap:self.definitionsMap];
}

- (NSDictionary *)definitionForId:(NSString *)definitionId {
    return self.definitionsMap[definitionId];
}

- (NSDictionary *)defaultParamsForDefinition:(NSDictionary *)def {
    NSMutableDictionary *params = [NSMutableDictionary dictionary];
    for (NSDictionary *p in FFArr(def[@"params"])) {
        if (![p isKindOfClass:[NSDictionary class]]) continue;
        NSString *key = FFStr(p[@"key"]);
        id defVal = p[@"default"];
        if (key.length > 0 && defVal != nil && defVal != [NSNull null]) params[key] = defVal;
    }
    return params;
}

// ============ Toolbar actions ============

- (void)libraryTapped {
    __weak typeof(self) weakSelf = self;
    [[FFAPIClient shared] listNodesWithCompletion:^(id json, NSError *error) {
        __strong typeof(weakSelf) strongSelf = weakSelf;
        if (!strongSelf) return;
        if (error) {
            [FFUtils showAlertFrom:strongSelf title:@"加载节点库失败" message:error.localizedDescription];
            return;
        }
        [strongSelf applyDefinitions:FFArr(FFDict(json)[@"nodes"])];
        NodeLibraryViewController *lib = [[NodeLibraryViewController alloc] initWithDefinitions:strongSelf.definitions onSelect:^(NSDictionary *definition) {
            NSString *nodeId = [strongSelf.canvas addNodeWithDefinitionId:FFStr(definition[@"id"])];
            if (nodeId.length > 0) {
                [strongSelf showToast:[NSString stringWithFormat:@"已添加节点：%@", FFStr(definition[@"title"])]];
            }
        }];
        UINavigationController *nav = [[UINavigationController alloc] initWithRootViewController:lib];
        [strongSelf presentViewController:nav animated:YES completion:nil];
    }];
}

- (void)demoTapped {
    NSDictionary *inputDef = [self definitionForId:@"input.text"];
    NSDictionary *llmDef = [self definitionForId:@"llm.chat"];
    NSDictionary *outputDef = [self definitionForId:@"output.show"];
    if (!inputDef || !llmDef || !outputDef) {
        [self showToast:@"内置节点尚未加载完成"];
        return;
    }
    NSString *inputId = FFNewId(@"n");
    NSString *llmId = FFNewId(@"n");
    NSString *outputId = FFNewId(@"n");
    NSMutableDictionary *inputParams = [[self defaultParamsForDefinition:inputDef] mutableCopy];
    inputParams[@"value"] = @"用一句话介绍 AI 工作流节点平台";
    NSMutableDictionary *llmParams = [[self defaultParamsForDefinition:llmDef] mutableCopy];
    llmParams[@"system_prompt"] = @"你是一个简洁专业的中文 AI 助手。";
    NSMutableDictionary *outputParams = [[self defaultParamsForDefinition:outputDef] mutableCopy];
    outputParams[@"label"] = @"AI 回复";

    NSDictionary *graph = @{
        @"nodes": @[
            @{@"id": inputId, @"definitionId": @"input.text", @"position": @{@"x": @60, @"y": @120}, @"params": inputParams},
            @{@"id": llmId, @"definitionId": @"llm.chat", @"position": @{@"x": @360, @"y": @100}, @"params": llmParams},
            @{@"id": outputId, @"definitionId": @"output.show", @"position": @{@"x": @680, @"y": @120}, @"params": outputParams}
        ],
        @"edges": @[
            @{@"id": FFNewId(@"e"), @"source": inputId, @"sourceHandle": @"text", @"target": llmId, @"targetHandle": @"prompt"},
            @{@"id": FFNewId(@"e"), @"source": llmId, @"sourceHandle": @"text", @"target": outputId, @"targetHandle": @"value"}
        ]
    };
    [self.canvas loadGraph:graph];
    self.dirty = YES;
    self.panelSegment.selectedSegmentIndex = 0;
    [self rebuildPanel];
    [self showToast:@"已载入示例：文本输入 → LLM 对话 → 输出展示"];
}

- (void)saveTapped {
    [self saveWithCompletion:^(BOOL ok) {
        if (ok) [self showToast:@"已保存 ✓"];
    }];
}

- (void)saveWithCompletion:(void (^)(BOOL ok))completion {
    NSMutableDictionary *patch = [NSMutableDictionary dictionary];
    patch[@"title"] = self.workflowTitle.length ? self.workflowTitle : @"未命名工作流";
    patch[@"description"] = self.workflowDescription ?: @"";
    patch[@"graph"] = [self.canvas graphDictionary];
    __weak typeof(self) weakSelf = self;
    [[FFAPIClient shared] updateWorkflow:self.workflowId patch:patch completion:^(id json, NSError *error) {
        __strong typeof(weakSelf) strongSelf = weakSelf;
        if (!strongSelf) return;
        if (error) {
            [FFUtils showAlertFrom:strongSelf title:@"保存失败" message:error.localizedDescription];
            if (completion) completion(NO);
            return;
        }
        strongSelf.workflowTitle = FFStr(FFDict(json)[@"title"]).length ? FFStr(FFDict(json)[@"title"]) : strongSelf.workflowTitle;
        strongSelf.navigationItem.title = strongSelf.workflowTitle;
        strongSelf.dirty = NO;
        if (completion) completion(YES);
    }];
}

- (void)validateTapped {
    [self saveWithCompletion:^(BOOL ok) {
        if (!ok) return;
        __weak typeof(self) weakSelf = self;
        [[FFAPIClient shared] validateWorkflow:self.workflowId completion:^(id json, NSError *error) {
            __strong typeof(weakSelf) strongSelf = weakSelf;
            if (!strongSelf) return;
            if (error) {
                [FFUtils showAlertFrom:strongSelf title:@"校验失败" message:error.localizedDescription];
                return;
            }
            NSDictionary *dict = FFDict(json);
            BOOL valid = [dict[@"valid"] boolValue];
            NSArray *issues = FFArr(dict[@"issues"]);
            if (valid) {
                [FFUtils showAlertFrom:strongSelf title:@"校验通过" message:@"工作流图合法，可以运行 ✓"];
                [strongSelf showToast:@"校验通过 ✓"];
                return;
            }
            NSMutableArray *lines = [NSMutableArray array];
            for (NSDictionary *issue in issues) {
                if (![issue isKindOfClass:[NSDictionary class]]) continue;
                NSString *msg = FFStr(issue[@"message"]);
                if (msg.length) [lines addObject:[NSString stringWithFormat:@"• %@", msg]];
            }
            NSString *text = lines.count ? [lines componentsJoinedByString:@"\n"] : @"工作流校验未通过";
            [FFUtils showAlertFrom:strongSelf title:[NSString stringWithFormat:@"校验发现 %ld 个问题", (long)issues.count] message:text];
        }];
    }];
}

- (void)runTapped {
    NSArray *nodes = FFArr([[self.canvas graphDictionary] objectForKey:@"nodes"]);
    if (nodes.count == 0) {
        [self showToast:@"请先添加节点"];
        return;
    }
    [self saveWithCompletion:^(BOOL ok) {
        if (!ok) return;
        [self.sse cancel];
        self.sse = nil;
        __weak typeof(self) weakSelf = self;
        [[FFAPIClient shared] createRunForWorkflow:self.workflowId inputs:@{} completion:^(id json, NSError *error) {
            __strong typeof(weakSelf) strongSelf = weakSelf;
            if (!strongSelf) return;
            if (error) {
                NSArray *issues = error.userInfo[@"issues"];
                NSString *msg = error.localizedDescription;
                if ([issues isKindOfClass:[NSArray class]] && issues.count > 0) {
                    NSMutableArray *lines = [NSMutableArray arrayWithObject:msg];
                    for (NSDictionary *issue in issues) {
                        if ([issue isKindOfClass:[NSDictionary class]]) {
                            [lines addObject:[NSString stringWithFormat:@"• %@", FFStr(issue[@"message"])]];
                        }
                    }
                    msg = [lines componentsJoinedByString:@"\n"];
                }
                [FFUtils showAlertFrom:strongSelf title:@"无法运行" message:msg];
                return;
            }
            NSString *runId = FFStr(FFDict(json)[@"id"]);
            [strongSelf beginRunWithId:runId];
        }];
    }];
}

- (void)beginRunWithId:(NSString *)runId {
    self.runId = runId;
    self.runStatus = @"queued";
    self.runError = nil;
    self.progressText = nil;
    self.runResults = @[];
    [self.runLogs removeAllObjects];
    self.resultsDirty = YES;
    [self.canvas resetStatuses];
    self.panelSegment.selectedSegmentIndex = 1;
    [self rebuildPanel];

    __weak typeof(self) weakSelf = self;
    self.sse = [[FFAPIClient shared] streamRunEvents:runId onEvent:^(NSDictionary *event) {
        __strong typeof(weakSelf) strongSelf = weakSelf;
        if (!strongSelf) return;
        [strongSelf handleRunEvent:event];
    } onError:^(NSError *error) {
        __strong typeof(weakSelf) strongSelf = weakSelf;
        if (!strongSelf) return;
        strongSelf.runError = error.localizedDescription;
        [strongSelf updateRunUI];
    } onComplete:^{
        // terminal event already handled
    }];
}

- (void)handleRunEvent:(NSDictionary *)event {
    NSString *type = FFStr(event[@"type"]);
    NSString *nodeId = FFStr(event[@"nodeId"]);
    NSDictionary *data = FFDict(event[@"data"]);
    NSString *nodeSuffix = nodeId.length ? [NSString stringWithFormat:@" [%@]", nodeId] : @"";

    if ([type isEqualToString:@"run.started"]) {
        self.runStatus = @"running";
    } else if ([type isEqualToString:@"run.succeeded"]) {
        self.runStatus = @"succeeded";
        NSDictionary *outputs = FFDict(data[@"outputs"]);
        NSArray *results = FFArr(outputs[@"results"]);
        self.runResults = results;
        self.resultsDirty = YES;
    } else if ([type isEqualToString:@"run.failed"]) {
        self.runStatus = @"failed";
        NSDictionary *err = FFDict(data[@"error"]);
        self.runError = FFStr(err[@"message"]).length ? FFStr(err[@"message"]) : @"运行失败";
    } else if ([type isEqualToString:@"run.canceled"]) {
        self.runStatus = @"canceled";
    } else if ([type isEqualToString:@"node.started"]) {
        [self.canvas setStatus:@"running" forNodeId:nodeId];
    } else if ([type isEqualToString:@"node.progress"]) {
        NSString *msg = FFStr(data[@"message"]);
        NSInteger percent = [data[@"percent"] integerValue];
        self.progressText = msg.length ? [NSString stringWithFormat:@"%ld%% %@", (long)percent, msg] : [NSString stringWithFormat:@"%ld%%", (long)percent];
    } else if ([type isEqualToString:@"node.succeeded"]) {
        [self.canvas setStatus:@"succeeded" forNodeId:nodeId];
    } else if ([type isEqualToString:@"node.failed"]) {
        BOOL canceled = [data[@"canceled"] boolValue];
        [self.canvas setStatus:canceled ? @"canceled" : @"failed" forNodeId:nodeId];
        NSDictionary *err = FFDict(data[@"error"]);
        if (FFStr(err[@"message"]).length) {
            [self showToast:[NSString stringWithFormat:@"节点失败：%@", FFStr(err[@"message"])]];
        }
    } else if ([type isEqualToString:@"node.skipped"]) {
        BOOL canceled = [data[@"canceled"] boolValue];
        [self.canvas setStatus:canceled ? @"canceled" : @"skipped" forNodeId:nodeId];
    }

    NSString *line = [NSString stringWithFormat:@"#%ld %@%@", (long)[event[@"seq"] integerValue], type, nodeSuffix];
    if ([type isEqualToString:@"node.progress"] && FFStr(data[@"message"]).length) {
        line = [line stringByAppendingFormat:@" — %@", FFStr(data[@"message"])];
    }
    if ([type isEqualToString:@"run.failed"] && FFStr(self.runError).length) {
        line = [line stringByAppendingFormat:@" — %@", self.runError];
    }
    [self.runLogs addObject:line];
    if (self.runLogs.count > 120) [self.runLogs removeObjectAtIndex:0];
    [self updateRunUI];
}

- (void)updateRunUI {
    NSDictionary *labels = @{
        @"queued": @"排队中",
        @"running": @"运行中",
        @"succeeded": @"运行成功",
        @"failed": @"运行失败",
        @"canceled": @"已取消"
    };
    NSString *statusText = self.runStatus.length ? (labels[self.runStatus] ?: self.runStatus) : @"未运行";
    if ([self.runStatus isEqualToString:@"running"] && self.progressText.length) {
        statusText = [NSString stringWithFormat:@"%@ · %@", statusText, self.progressText];
    }
    if (self.runStatusLabel) self.runStatusLabel.text = statusText;
    if (self.runErrorLabel) {
        self.runErrorLabel.text = self.runError ?: @"";
        self.runErrorLabel.hidden = self.runError.length == 0;
    }
    BOOL running = [self.runStatus isEqualToString:@"running"] || [self.runStatus isEqualToString:@"queued"];
    if (self.runCancelButton) self.runCancelButton.hidden = !running;
    if (self.runLogTextView) {
        self.runLogTextView.text = [self.runLogs componentsJoinedByString:@"\n"];
        if (self.runLogTextView.text.length > 0) {
            NSRange bottom = NSMakeRange(self.runLogTextView.text.length - 1, 1);
            [self.runLogTextView scrollRangeToVisible:bottom];
        }
    }
    if (self.resultsView && self.resultsDirty) {
        [self.resultsView setResults:self.runResults];
        self.resultsDirty = NO;
    }
}

- (void)cancelRunTapped {
    if (self.runId.length == 0) return;
    __weak typeof(self) weakSelf = self;
    [[FFAPIClient shared] cancelRun:self.runId completion:^(id json, NSError *error) {
        __strong typeof(weakSelf) strongSelf = weakSelf;
        if (!strongSelf) return;
        if (error) [FFUtils showAlertFrom:strongSelf title:@"取消失败" message:error.localizedDescription];
        else [strongSelf showToast:@"已请求取消运行"];
    }];
}

- (void)agentTapped {
    self.panelSegment.selectedSegmentIndex = 0;
    __weak typeof(self) weakSelf = self;
    AgentViewController *agent = [[AgentViewController alloc] initWithWorkflowId:self.workflowId currentGraph:[self.canvas graphDictionary] onApply:^(NSDictionary *graph) {
        __strong typeof(weakSelf) strongSelf = weakSelf;
        if (!strongSelf) return;
        [strongSelf.canvas loadGraph:graph];
        strongSelf.dirty = YES;
        strongSelf.panelSegment.selectedSegmentIndex = 0;
        [strongSelf rebuildPanel];
        [strongSelf showToast:@"已应用 Agent 工作流到画布，请检查后保存/运行"];
    }];
    UINavigationController *nav = [[UINavigationController alloc] initWithRootViewController:agent];
    [self presentViewController:nav animated:YES completion:nil];
}

- (void)publishTapped {
    __weak typeof(self) weakSelf = self;
    [self saveWithCompletion:^(BOOL ok) {
        __strong typeof(weakSelf) strongSelf = weakSelf;
        if (!strongSelf || !ok) return;
        PublishViewController *publish = [[PublishViewController alloc] initWithWorkflowId:strongSelf.workflowId defaultTitle:strongSelf.workflowTitle defaultDescription:strongSelf.workflowDescription onPublished:^(NSDictionary *app) {
            NSString *slug = FFStr(app[@"slug"]);
            [strongSelf showToast:[NSString stringWithFormat:@"已发布应用：/apps/%@", slug]];
        }];
        UINavigationController *nav = [[UINavigationController alloc] initWithRootViewController:publish];
        [strongSelf presentViewController:nav animated:YES completion:nil];
    }];
}

// ============ Bottom panel ============

- (void)segmentChanged {
    [self rebuildPanel];
}

- (void)clearPanel {
    for (UIView *v in [self.panelScrollView.subviews copy]) {
        [v removeFromSuperview];
    }
    self.runStatusLabel = nil;
    self.runErrorLabel = nil;
    self.runLogTextView = nil;
    self.runCancelButton = nil;
    self.resultsView = nil;
}

- (UIStackView *)newPanelStack {
    UIStackView *stack = [[UIStackView alloc] init];
    stack.axis = UILayoutConstraintAxisVertical;
    stack.spacing = 10;
    stack.alignment = UIStackViewAlignmentFill;
    stack.translatesAutoresizingMaskIntoConstraints = NO;
    [self.panelScrollView addSubview:stack];
    [NSLayoutConstraint activateConstraints:@[
        [stack.topAnchor constraintEqualToAnchor:self.panelScrollView.contentLayoutGuide.topAnchor constant:8],
        [stack.leadingAnchor constraintEqualToAnchor:self.panelScrollView.contentLayoutGuide.leadingAnchor constant:14],
        [stack.trailingAnchor constraintEqualToAnchor:self.panelScrollView.contentLayoutGuide.trailingAnchor constant:-14],
        [stack.bottomAnchor constraintEqualToAnchor:self.panelScrollView.contentLayoutGuide.bottomAnchor constant:-14],
        [stack.widthAnchor constraintEqualToAnchor:self.panelScrollView.frameLayoutGuide.widthAnchor constant:-28]
    ]];
    return stack;
}

- (void)rebuildPanel {
    [self clearPanel];
    if (self.panelSegment.selectedSegmentIndex == 1) {
        [self rebuildRunPanel];
    } else {
        [self rebuildPropertiesPanel];
    }
}

- (UILabel *)panelLabel:(NSString *)text {
    return [FFUtils labelWithText:text font:[UIFont systemFontOfSize:12 weight:UIFontWeightMedium] color:FFHexColor(0x94a3b8)];
}

- (UILabel *)sectionTitle:(NSString *)text {
    return [FFUtils labelWithText:text font:[UIFont systemFontOfSize:12 weight:UIFontWeightSemibold] color:FFHexColor(0xcbd5e1)];
}

- (UITextField *)panelTextField:(NSString *)placeholder identifier:(NSString *)identifier text:(NSString *)text {
    UITextField *field = [FFUtils textFieldWithPlaceholder:placeholder];
    field.accessibilityIdentifier = identifier;
    field.text = text;
    field.translatesAutoresizingMaskIntoConstraints = NO;
    [field.heightAnchor constraintEqualToConstant:38].active = YES;
    [field addTarget:self action:@selector(propTextFieldChanged:) forControlEvents:UIControlEventEditingChanged];
    return field;
}

- (UITextView *)panelTextView:(NSString *)identifier text:(NSString *)text height:(CGFloat)height {
    UITextView *tv = [[UITextView alloc] init];
    tv.accessibilityIdentifier = identifier;
    tv.text = text;
    tv.font = [UIFont systemFontOfSize:13];
    tv.textColor = FFHexColor(0xe2e8f0);
    tv.backgroundColor = FFHexColor(0x0a1120);
    tv.layer.cornerRadius = 8;
    tv.layer.borderWidth = 1;
    tv.layer.borderColor = FFHexColor(0x1e2a44).CGColor;
    tv.delegate = self;
    tv.translatesAutoresizingMaskIntoConstraints = NO;
    [tv.heightAnchor constraintEqualToConstant:height].active = YES;
    return tv;
}

- (void)rebuildPropertiesPanel {
    UIStackView *stack = [self newPanelStack];
    NSDictionary *node = [self.canvas selectedNode];
    if (node) {
        NSDictionary *def = [self definitionForId:FFStr(node[@"definitionId"])] ?: @{};
        UILabel *titleLabel = [FFUtils labelWithText:[NSString stringWithFormat:@"节点属性 · %@", FFStr(def[@"title"])] font:[UIFont systemFontOfSize:13 weight:UIFontWeightSemibold] color:FFHexColor(0xcbd5e1)];
        [stack addArrangedSubview:titleLabel];

        [stack addArrangedSubview:[self panelLabel:@"显示名称"]];
        UITextField *labelField = [self panelTextField:FFStr(def[@"title"]) identifier:@"label" text:FFStr(node[@"label"])];
        [stack addArrangedSubview:labelField];

        NSDictionary *paramsValues = FFDict(node[@"params"]);
        NSMutableDictionary *enumMap = [NSMutableDictionary dictionary];
        NSMutableDictionary *typesMap = [NSMutableDictionary dictionary];
        for (NSDictionary *param in FFArr(def[@"params"])) {
            if (![param isKindOfClass:[NSDictionary class]]) continue;
            NSString *key = FFStr(param[@"key"]);
            if (key.length == 0) continue;
            NSString *identifier = [NSString stringWithFormat:@"param:%@", key];
            NSString *type = FFStr(param[@"type"]);
            NSString *labelText = FFStr(param[@"label"]);
            if (labelText.length == 0) labelText = key;
            if ([param[@"required"] boolValue]) labelText = [labelText stringByAppendingString:@" *"];
            [stack addArrangedSubview:[self panelLabel:labelText]];
            id value = paramsValues[key];
            typesMap[key] = type;

            if ([type isEqualToString:@"textarea"]) {
                UITextView *tv = [self panelTextView:identifier text:value ? FFStr(value) : @"" height:68];
                [stack addArrangedSubview:tv];
            } else if ([type isEqualToString:@"boolean"]) {
                UISwitch *sw = [[UISwitch alloc] init];
                sw.accessibilityIdentifier = identifier;
                sw.on = [value boolValue];
                [sw addTarget:self action:@selector(propSwitchChanged:) forControlEvents:UIControlEventValueChanged];
                [stack addArrangedSubview:sw];
            } else if ([type isEqualToString:@"enum"]) {
                NSArray *options = FFArr(param[@"options"]);
                if (options.count == 0) options = @[];
                enumMap[identifier] = options;
                UISegmentedControl *seg = [[UISegmentedControl alloc] initWithItems:options];
                seg.accessibilityIdentifier = identifier;
                NSString *current = value ? FFStr(value) : (options.count ? FFStr(options[0]) : @"");
                NSUInteger idx = [options indexOfObject:current];
                seg.selectedSegmentIndex = idx == NSNotFound ? (options.count ? 0 : UISegmentedControlNoSegment) : (NSInteger)idx;
                [seg addTarget:self action:@selector(propEnumChanged:) forControlEvents:UIControlEventValueChanged];
                [stack addArrangedSubview:seg];
            } else {
                NSString *textValue = value ? FFStr(value) : @"";
                UITextField *field = [self panelTextField:FFStr(param[@"description"]) identifier:identifier text:textValue];
                if ([type isEqualToString:@"number"] || [type isEqualToString:@"integer"]) {
                    field.keyboardType = [type isEqualToString:@"integer"] ? UIKeyboardTypeNumberPad : UIKeyboardTypeDecimalPad;
                }
                [stack addArrangedSubview:field];
            }
        }
        self.enumOptionsMap = [enumMap copy];
        self.paramTypesMap = [typesMap copy];

        // Input/output port info
        NSMutableArray *portLines = [NSMutableArray array];
        for (NSDictionary *port in FFArr(def[@"inputs"])) {
            [portLines addObject:[NSString stringWithFormat:@"输入 %@ (%@)%@", FFStr(port[@"title"]).length ? FFStr(port[@"title"]) : FFStr(port[@"name"]), FFStr(port[@"type"]), [port[@"required"] boolValue] ? @" *" : @""]];
        }
        for (NSDictionary *port in FFArr(def[@"outputs"])) {
            [portLines addObject:[NSString stringWithFormat:@"输出 %@ (%@)", FFStr(port[@"title"]).length ? FFStr(port[@"title"]) : FFStr(port[@"name"]), FFStr(port[@"type"])]];
        }
        if (portLines.count > 0) {
            UILabel *ports = [FFUtils labelWithText:[portLines componentsJoinedByString:@"  ·  "] font:[UIFont systemFontOfSize:11] color:FFHexColor(0x64748b)];
            [stack addArrangedSubview:ports];
        }

        UILabel *tip = [FFUtils labelWithText:@"连线方法：先点击上游节点右侧输出圆点，再点击下游节点左侧输入圆点；空白处点击可取消连线。" font:[UIFont systemFontOfSize:11] color:FFHexColor(0x64748b)];
        [stack addArrangedSubview:tip];

        UIButton *deleteBtn = [FFUtils buttonWithTitle:@"删除该节点" style:@"danger"];
        [deleteBtn addTarget:self action:@selector(deleteNodeTapped) forControlEvents:UIControlEventTouchUpInside];
        [stack addArrangedSubview:deleteBtn];
        return;
    }

    UILabel *titleLabel = [FFUtils labelWithText:@"工作流设置" font:[UIFont systemFontOfSize:13 weight:UIFontWeightSemibold] color:FFHexColor(0xcbd5e1)];
    [stack addArrangedSubview:titleLabel];
    [stack addArrangedSubview:[self panelLabel:@"标题"]];
    UITextField *titleField = [self panelTextField:@"工作流标题" identifier:@"workflow:title" text:self.workflowTitle];
    [stack addArrangedSubview:titleField];
    [stack addArrangedSubview:[self panelLabel:@"描述"]];
    UITextView *descView = [self panelTextView:@"workflow:desc" text:self.workflowDescription height:56];
    [stack addArrangedSubview:descView];
    UILabel *hint = [FFUtils labelWithText:@"点击画布中的节点可编辑参数；从节点库添加节点，或点击工具栏「示例」载入示例工作流。连线方式：点击上游输出圆点，再点击下游输入圆点。" font:[UIFont systemFontOfSize:11.5] color:FFHexColor(0x64748b)];
    [stack addArrangedSubview:hint];
}

- (void)rebuildRunPanel {
    UIStackView *stack = [self newPanelStack];
    UIStackView *headRow = [[UIStackView alloc] init];
    headRow.axis = UILayoutConstraintAxisHorizontal;
    headRow.alignment = UIStackViewAlignmentCenter;
    headRow.spacing = 8;
    UILabel *statusLabel = [FFUtils labelWithText:@"未运行" font:[UIFont systemFontOfSize:13 weight:UIFontWeightSemibold] color:FFHexColor(0xcbd5e1)];
    statusLabel.numberOfLines = 0;
    self.runStatusLabel = statusLabel;
    [headRow addArrangedSubview:statusLabel];
    UIView *spacer = [[UIView alloc] init];
    [spacer setContentHuggingPriority:UILayoutPriorityDefaultLow forAxis:UILayoutConstraintAxisHorizontal];
    [headRow addArrangedSubview:spacer];
    UIButton *cancelBtn = [FFUtils buttonWithTitle:@"取消运行" style:@"danger"];
    cancelBtn.titleLabel.font = [UIFont systemFontOfSize:12 weight:UIFontWeightSemibold];
    [cancelBtn addTarget:self action:@selector(cancelRunTapped) forControlEvents:UIControlEventTouchUpInside];
    self.runCancelButton = cancelBtn;
    [headRow addArrangedSubview:cancelBtn];
    [stack addArrangedSubview:headRow];

    UILabel *errorLabel = [FFUtils labelWithText:@"" font:[UIFont systemFontOfSize:12] color:FFHexColor(0xfca5a5)];
    errorLabel.hidden = YES;
    self.runErrorLabel = errorLabel;
    [stack addArrangedSubview:errorLabel];

    [stack addArrangedSubview:[self sectionTitle:@"运行结果"]];
    FFResultView *resultsView = [[FFResultView alloc] init];
    resultsView.translatesAutoresizingMaskIntoConstraints = NO;
    self.resultsView = resultsView;
    self.resultsDirty = YES;
    [stack addArrangedSubview:resultsView];

    [stack addArrangedSubview:[self sectionTitle:@"事件日志"]];
    UITextView *logView = [self panelTextView:@"run:log" text:@"" height:110];
    logView.editable = NO;
    logView.font = [UIFont monospacedSystemFontOfSize:10.5 weight:UIFontWeightRegular];
    logView.textColor = FFHexColor(0x94a3b8);
    self.runLogTextView = logView;
    [stack addArrangedSubview:logView];
    [self updateRunUI];
}

- (void)propTextFieldChanged:(UITextField *)sender {
    NSString *identifier = sender.accessibilityIdentifier ?: @"";
    NSString *text = sender.text ?: @"";
    if ([identifier isEqualToString:@"workflow:title"]) {
        self.workflowTitle = text;
        self.navigationItem.title = text.length ? text : @"工作流";
        self.dirty = YES;
        return;
    }
    if ([identifier isEqualToString:@"label"]) {
        [self.canvas updateSelectedNodeLabel:[text stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]]];
        return;
    }
    if ([identifier hasPrefix:@"param:"]) {
        NSString *key = [identifier substringFromIndex:6];
        NSString *type = self.paramTypesMap[key] ?: @"string";
        if ([type isEqualToString:@"integer"]) {
            if (text.length == 0) [self.canvas updateSelectedNodeParamKey:key value:nil];
            else [self.canvas updateSelectedNodeParamKey:key value:@([text integerValue])];
        } else if ([type isEqualToString:@"number"]) {
            if (text.length == 0) [self.canvas updateSelectedNodeParamKey:key value:nil];
            else [self.canvas updateSelectedNodeParamKey:key value:@([text doubleValue])];
        } else {
            [self.canvas updateSelectedNodeParamKey:key value:text];
        }
    }
}

- (void)propSwitchChanged:(UISwitch *)sender {
    NSString *identifier = sender.accessibilityIdentifier ?: @"";
    if ([identifier hasPrefix:@"param:"]) {
        NSString *key = [identifier substringFromIndex:6];
        [self.canvas updateSelectedNodeParamKey:key value:@(sender.isOn)];
    }
}

- (void)propEnumChanged:(UISegmentedControl *)sender {
    NSString *identifier = sender.accessibilityIdentifier ?: @"";
    NSArray *options = self.enumOptionsMap[identifier];
    if (![options isKindOfClass:[NSArray class]]) return;
    NSInteger idx = sender.selectedSegmentIndex;
    if (idx >= 0 && idx < (NSInteger)options.count && [identifier hasPrefix:@"param:"]) {
        NSString *key = [identifier substringFromIndex:6];
        [self.canvas updateSelectedNodeParamKey:key value:options[idx]];
    }
}

- (void)textViewDidChange:(UITextView *)textView {
    NSString *identifier = textView.accessibilityIdentifier ?: @"";
    if ([identifier isEqualToString:@"workflow:desc"]) {
        self.workflowDescription = textView.text ?: @"";
        self.dirty = YES;
    } else if ([identifier hasPrefix:@"param:"]) {
        NSString *key = [identifier substringFromIndex:6];
        [self.canvas updateSelectedNodeParamKey:key value:textView.text ?: @""];
    }
}

- (void)deleteNodeTapped {
    [self.canvas deleteSelectedNode];
    self.dirty = YES;
    [self rebuildPanel];
    [self showToast:@"已删除节点"];
}

// ============ UIScrollViewDelegate / gesture delegate ============

- (UIView *)viewForZoomingInScrollView:(UIScrollView *)scrollView {
    return scrollView == self.canvasScrollView ? self.canvas : nil;
}

- (BOOL)gestureRecognizer:(UIGestureRecognizer *)gestureRecognizer shouldReceiveTouch:(UITouch *)touch {
    if (gestureRecognizer == self.canvasScrollView.panGestureRecognizer) {
        UIView *v = touch.view;
        while (v) {
            if ([v isKindOfClass:[FFNodeCardView class]]) return NO;
            v = v.superview;
        }
    }
    return YES;
}

@end
