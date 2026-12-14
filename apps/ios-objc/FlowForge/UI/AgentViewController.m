#import "AgentViewController.h"
#import <objc/runtime.h>
#import "Core/FFAPIClient.h"
#import "Core/FFUtils.h"

static char kAgentGraphKey;

@interface AgentViewController () <UITextViewDelegate>
@property (nonatomic, copy) NSString *workflowId;
@property (nonatomic, copy) NSDictionary *currentGraph;
@property (nonatomic, copy) void (^onApply)(NSDictionary *graph);
@property (nonatomic, copy) NSString *sessionId;
@property (nonatomic, strong) UIScrollView *scrollView;
@property (nonatomic, strong) UIStackView *stack;
@property (nonatomic, strong) UITextView *inputView;
@property (nonatomic, strong) UIButton *sendButton;
@property (nonatomic, strong) UILabel *loadingLabel;
@property (nonatomic, assign) BOOL loading;
@end

@implementation AgentViewController

- (instancetype)initWithWorkflowId:(NSString *)workflowId
                      currentGraph:(NSDictionary *)graph
                           onApply:(void (^)(NSDictionary *))onApply {
    self = [super initWithNibName:nil bundle:nil];
    if (self) {
        _workflowId = [workflowId copy];
        _currentGraph = [graph copy];
        _onApply = [onApply copy];
    }
    return self;
}

- (void)viewDidLoad {
    [super viewDidLoad];
    self.title = @"✨ AI 编排助手";
    self.view.backgroundColor = FFHexColor(0x070b14);
    self.navigationItem.leftBarButtonItem = [[UIBarButtonItem alloc] initWithTitle:@"关闭" style:UIBarButtonItemStylePlain target:self action:@selector(closeTapped)];

    self.scrollView = [[UIScrollView alloc] init];
    self.scrollView.translatesAutoresizingMaskIntoConstraints = NO;
    self.scrollView.keyboardDismissMode = UIScrollViewKeyboardDismissModeOnDrag;
    [self.view addSubview:self.scrollView];

    self.stack = [[UIStackView alloc] init];
    self.stack.axis = UILayoutConstraintAxisVertical;
    self.stack.spacing = 12;
    self.stack.translatesAutoresizingMaskIntoConstraints = NO;
    [self.scrollView addSubview:self.stack];
    [NSLayoutConstraint activateConstraints:@[
        [self.stack.topAnchor constraintEqualToAnchor:self.scrollView.contentLayoutGuide.topAnchor constant:14],
        [self.stack.leadingAnchor constraintEqualToAnchor:self.scrollView.contentLayoutGuide.leadingAnchor constant:14],
        [self.stack.trailingAnchor constraintEqualToAnchor:self.scrollView.contentLayoutGuide.trailingAnchor constant:-14],
        [self.stack.bottomAnchor constraintEqualToAnchor:self.scrollView.contentLayoutGuide.bottomAnchor constant:-14],
        [self.stack.widthAnchor constraintEqualToAnchor:self.scrollView.frameLayoutGuide.widthAnchor constant:-28]
    ]];

    UIView *inputBar = [[UIView alloc] init];
    inputBar.backgroundColor = FFHexColor(0x0d1424);
    inputBar.translatesAutoresizingMaskIntoConstraints = NO;
    [self.view addSubview:inputBar];
    [NSLayoutConstraint activateConstraints:@[
        [inputBar.leadingAnchor constraintEqualToAnchor:self.view.leadingAnchor],
        [inputBar.trailingAnchor constraintEqualToAnchor:self.view.trailingAnchor],
        [inputBar.bottomAnchor constraintEqualToAnchor:self.view.keyboardLayoutGuide.topAnchor],
        [self.scrollView.topAnchor constraintEqualToAnchor:self.view.safeAreaLayoutGuide.topAnchor],
        [self.scrollView.leadingAnchor constraintEqualToAnchor:self.view.leadingAnchor],
        [self.scrollView.trailingAnchor constraintEqualToAnchor:self.view.trailingAnchor],
        [self.scrollView.bottomAnchor constraintEqualToAnchor:inputBar.topAnchor]
    ]];

    self.inputView = [[UITextView alloc] init];
    self.inputView.backgroundColor = FFHexColor(0x0a1120);
    self.inputView.textColor = FFHexColor(0xe2e8f0);
    self.inputView.font = [UIFont systemFontOfSize:13.5];
    self.inputView.layer.cornerRadius = 8;
    self.inputView.layer.borderWidth = 1;
    self.inputView.layer.borderColor = FFHexColor(0x1e2a44).CGColor;
    self.inputView.translatesAutoresizingMaskIntoConstraints = NO;
    self.inputView.delegate = self;
    [inputBar addSubview:self.inputView];

    self.sendButton = [FFUtils buttonWithTitle:@"发送" style:@"primary"];
    self.sendButton.titleLabel.font = [UIFont systemFontOfSize:13 weight:UIFontWeightSemibold];
    [self.sendButton addTarget:self action:@selector(sendTapped) forControlEvents:UIControlEventTouchUpInside];
    self.sendButton.translatesAutoresizingMaskIntoConstraints = NO;
    [inputBar addSubview:self.sendButton];

    [NSLayoutConstraint activateConstraints:@[
        [self.inputView.topAnchor constraintEqualToAnchor:inputBar.topAnchor constant:8],
        [self.inputView.leadingAnchor constraintEqualToAnchor:inputBar.leadingAnchor constant:12],
        [self.inputView.bottomAnchor constraintEqualToAnchor:inputBar.safeAreaLayoutGuide.bottomAnchor constant:-8],
        [self.inputView.heightAnchor constraintEqualToConstant:44],
        [self.sendButton.leadingAnchor constraintEqualToAnchor:self.inputView.trailingAnchor constant:8],
        [self.sendButton.trailingAnchor constraintEqualToAnchor:inputBar.trailingAnchor constant:-12],
        [self.sendButton.centerYAnchor constraintEqualToAnchor:self.inputView.centerYAnchor],
        [self.sendButton.widthAnchor constraintEqualToConstant:64]
    ]];

    UILabel *welcome = [FFUtils labelWithText:@"描述你的需求，Agent 会根据平台节点目录自动编排工作流；生成后可预览校验结果并一键应用到画布。" font:[UIFont systemFontOfSize:13] color:FFHexColor(0x94a3b8)];
    [self.stack addArrangedSubview:welcome];

    NSArray *examples = @[
        @"做一个文案助手：用户输入主题，LLM 生成一段宣传文案并展示结果",
        @"把两个文本输入拼接起来，交给 LLM 改写后输出",
        @"生成一张 16:9 的科幻城市海报，并展示图片"
    ];
    for (NSString *example in examples) {
        UIButton *btn = [FFUtils buttonWithTitle:example style:@"secondary"];
        btn.titleLabel.font = [UIFont systemFontOfSize:12.5];
        btn.titleLabel.numberOfLines = 0;
        btn.contentHorizontalAlignment = UIControlContentHorizontalAlignmentLeft;
        [btn addTarget:self action:@selector(exampleTapped:) forControlEvents:UIControlEventTouchUpInside];
        [self.stack addArrangedSubview:btn];
    }
}

- (void)closeTapped {
    [self dismissViewControllerAnimated:YES completion:nil];
}

- (void)exampleTapped:(UIButton *)sender {
    self.inputView.text = [sender titleForState:UIControlStateNormal] ?: @"";
    [self sendTapped];
}

- (void)scrollToBottom {
    dispatch_async(dispatch_get_main_queue(), ^{
        [self.view layoutIfNeeded];
        CGFloat bottom = MAX(0, self.scrollView.contentSize.height - self.scrollView.bounds.size.height + self.scrollView.adjustedContentInset.bottom);
        [self.scrollView setContentOffset:CGPointMake(0, bottom) animated:YES];
    });
}

- (void)appendMessageRole:(NSString *)role content:(NSString *)content color:(UIColor *)color {
    UILabel *roleLabel = [FFUtils labelWithText:role font:[UIFont systemFontOfSize:10.5 weight:UIFontWeightBold] color:FFHexColor(0x64748b)];
    [self.stack addArrangedSubview:roleLabel];
    UIView *bubble = [[UIView alloc] init];
    bubble.backgroundColor = FFHexColor(0x111a2e);
    bubble.layer.cornerRadius = 10;
    bubble.layer.borderWidth = 1;
    bubble.layer.borderColor = FFHexColor(0x1e2a44).CGColor;
    bubble.translatesAutoresizingMaskIntoConstraints = NO;
    UILabel *label = [FFUtils labelWithText:content font:[UIFont systemFontOfSize:13.5] color:color ?: FFHexColor(0xe2e8f0)];
    label.translatesAutoresizingMaskIntoConstraints = NO;
    [bubble addSubview:label];
    [NSLayoutConstraint activateConstraints:@[
        [label.topAnchor constraintEqualToAnchor:bubble.topAnchor constant:10],
        [label.leadingAnchor constraintEqualToAnchor:bubble.leadingAnchor constant:10],
        [label.trailingAnchor constraintEqualToAnchor:bubble.trailingAnchor constant:-10],
        [label.bottomAnchor constraintEqualToAnchor:bubble.bottomAnchor constant:-10]
    ]];
    [self.stack addArrangedSubview:bubble];
}

- (void)appendAssistantResult:(NSDictionary *)result {
    NSString *reply = FFStr(result[@"reply"]);
    if (reply.length == 0) reply = [result[@"valid"] boolValue] ? @"已生成工作流。" : @"生成结果未通过校验。";
    [self appendMessageRole:@"AI 编排助手" content:reply color:FFHexColor(0xe2e8f0)];

    id graphRaw = result[@"graph"];
    NSDictionary *graph = [graphRaw isKindOfClass:[NSDictionary class]] ? graphRaw : nil;
    if (!graph) return;
    BOOL valid = [result[@"valid"] boolValue];
    NSArray *issues = FFArr(result[@"issues"]);
    NSArray *nodes = FFArr(graph[@"nodes"]);
    NSArray *edges = FFArr(graph[@"edges"]);

    UIView *card = [[UIView alloc] init];
    card.backgroundColor = FFHexColor(0x111a2e);
    card.layer.cornerRadius = 10;
    card.layer.borderWidth = 1;
    card.layer.borderColor = FFHexColor(0x2c3c5e).CGColor;
    card.translatesAutoresizingMaskIntoConstraints = NO;
    UIStackView *inner = [[UIStackView alloc] init];
    inner.axis = UILayoutConstraintAxisVertical;
    inner.spacing = 8;
    inner.translatesAutoresizingMaskIntoConstraints = NO;
    [card addSubview:inner];
    [NSLayoutConstraint activateConstraints:@[
        [inner.topAnchor constraintEqualToAnchor:card.topAnchor constant:10],
        [inner.leadingAnchor constraintEqualToAnchor:card.leadingAnchor constant:10],
        [inner.trailingAnchor constraintEqualToAnchor:card.trailingAnchor constant:-10],
        [inner.bottomAnchor constraintEqualToAnchor:card.bottomAnchor constant:-10]
    ]];

    NSString *meta = [NSString stringWithFormat:@"%ld 个节点 · %ld 条连线 · %@", (long)nodes.count, (long)edges.count, valid ? @"校验通过" : @"校验未通过"];
    UILabel *metaLabel = [FFUtils labelWithText:meta font:[UIFont systemFontOfSize:12 weight:UIFontWeightSemibold] color:valid ? FFHexColor(0x86efac) : FFHexColor(0xfca5a5)];
    [inner addArrangedSubview:metaLabel];

    NSMutableArray *nodeTitles = [NSMutableArray array];
    for (NSDictionary *node in nodes) {
        if (![node isKindOfClass:[NSDictionary class]]) continue;
        NSString *label = FFStr(node[@"label"]);
        NSString *text = label.length ? label : FFStr(node[@"definitionId"]);
        if (text.length) [nodeTitles addObject:text];
    }
    if (nodeTitles.count > 0) {
        UILabel *nodesLabel = [FFUtils labelWithText:[NSString stringWithFormat:@"节点：%@", [nodeTitles componentsJoinedByString:@"、"]] font:[UIFont systemFontOfSize:11.5] color:FFHexColor(0x94a3b8)];
        [inner addArrangedSubview:nodesLabel];
    }

    for (NSDictionary *issue in issues) {
        if (![issue isKindOfClass:[NSDictionary class]]) continue;
        UILabel *issueLabel = [FFUtils labelWithText:[NSString stringWithFormat:@"• %@", FFStr(issue[@"message"])] font:[UIFont systemFontOfSize:11.5] color:FFHexColor(0xfca5a5)];
        [inner addArrangedSubview:issueLabel];
    }

    if (valid) {
        UIButton *apply = [FFUtils buttonWithTitle:@"应用到画布" style:@"primary"];
        objc_setAssociatedObject(apply, &kAgentGraphKey, graph, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
        [apply addTarget:self action:@selector(applyTapped:) forControlEvents:UIControlEventTouchUpInside];
        [inner addArrangedSubview:apply];
    }
    [self.stack addArrangedSubview:card];
}

- (void)applyTapped:(UIButton *)sender {
    NSDictionary *graph = objc_getAssociatedObject(sender, &kAgentGraphKey);
    if (![graph isKindOfClass:[NSDictionary class]]) return;
    void (^callback)(NSDictionary *) = self.onApply;
    [self dismissViewControllerAnimated:YES completion:^{
        if (callback) callback(graph);
    }];
}

- (void)sendTapped {
    if (self.loading) return;
    NSString *content = [self.inputView.text stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
    if (content.length == 0) return;
    [self.view endEditing:YES];
    self.inputView.text = @"";
    [self appendMessageRole:@"你" content:content color:FFHexColor(0xe0e7ff)];
    self.loading = YES;
    self.sendButton.enabled = NO;
    [self.loadingLabel removeFromSuperview];
    self.loadingLabel = [FFUtils labelWithText:@"正在分析节点并编排工作流…" font:[UIFont systemFontOfSize:12.5] color:FFHexColor(0x94a3b8)];
    [self.stack addArrangedSubview:self.loadingLabel];
    [self scrollToBottom];

    __weak typeof(self) weakSelf = self;
    void (^sendBlock)(NSString *) = ^(NSString *sessionId) {
        __strong typeof(weakSelf) strongSelf = weakSelf;
        if (!strongSelf) return;
        [[FFAPIClient shared] sendAgentMessage:sessionId content:content currentGraph:strongSelf.currentGraph workflowId:strongSelf.workflowId completion:^(id json, NSError *error) {
            __strong typeof(weakSelf) strongSelf2 = weakSelf;
            if (!strongSelf2) return;
            strongSelf2.loading = NO;
            strongSelf2.sendButton.enabled = YES;
            [strongSelf2.loadingLabel removeFromSuperview];
            strongSelf2.loadingLabel = nil;
            if (error) {
                [strongSelf2 appendMessageRole:@"AI 编排助手" content:[NSString stringWithFormat:@"请求失败：%@", error.localizedDescription] color:FFHexColor(0xfca5a5)];
            } else {
                [strongSelf2 appendAssistantResult:FFDict(json)];
            }
            [strongSelf2 scrollToBottom];
        }];
    };

    if (self.sessionId.length > 0) {
        sendBlock(self.sessionId);
        return;
    }
    [[FFAPIClient shared] createAgentSessionWithWorkflowId:self.workflowId completion:^(id json, NSError *error) {
        __strong typeof(weakSelf) strongSelf = weakSelf;
        if (!strongSelf) return;
        if (error) {
            strongSelf.loading = NO;
            strongSelf.sendButton.enabled = YES;
            [strongSelf.loadingLabel removeFromSuperview];
            [strongSelf appendMessageRole:@"AI 编排助手" content:[NSString stringWithFormat:@"创建会话失败：%@", error.localizedDescription] color:FFHexColor(0xfca5a5)];
            return;
        }
        NSString *sid = FFStr(FFDict(FFDict(json)[@"session"])[@"id"]);
        strongSelf.sessionId = sid;
        if (sid.length > 0) sendBlock(sid);
    }];
}

@end
