#import "AppRunViewController.h"
#import "EditorViewController.h"
#import "Core/FFAPIClient.h"
#import "Core/FFSSEConnection.h"
#import "Core/FFResultView.h"
#import "Core/FFUtils.h"

@interface AppRunViewController ()
@property (nonatomic, copy) NSString *slug;
@property (nonatomic, strong) NSDictionary *app;
@property (nonatomic, strong) UIScrollView *scrollView;
@property (nonatomic, strong) UIStackView *stack;
@property (nonatomic, strong) UIActivityIndicatorView *spinner;
@property (nonatomic, strong) NSArray *fieldEntries;
@property (nonatomic, weak) UILabel *runStatusLabel;
@property (nonatomic, weak) UILabel *runErrorLabel;
@property (nonatomic, weak) UIButton *cancelButton;
@property (nonatomic, weak) UIButton *runButton;
@property (nonatomic, weak) UILabel *historyLabel;
@property (nonatomic, strong) FFResultView *resultsView;
@property (nonatomic, copy) NSString *runId;
@property (nonatomic, copy) NSString *runStatus;
@property (nonatomic, copy) NSString *runError;
@property (nonatomic, assign) BOOL running;
@property (nonatomic, strong) FFSSEConnection *sse;
@end

@implementation AppRunViewController

- (instancetype)initWithSlug:(NSString *)slug {
    self = [super initWithNibName:nil bundle:nil];
    if (self) {
        _slug = [slug copy];
        _fieldEntries = @[];
    }
    return self;
}

- (void)viewDidLoad {
    [super viewDidLoad];
    self.title = @"应用运行";
    self.view.backgroundColor = FFHexColor(0x070b14);

    self.scrollView = [[UIScrollView alloc] init];
    self.scrollView.translatesAutoresizingMaskIntoConstraints = NO;
    self.scrollView.keyboardDismissMode = UIScrollViewKeyboardDismissModeOnDrag;
    [self.view addSubview:self.scrollView];
    [NSLayoutConstraint activateConstraints:@[
        [self.scrollView.topAnchor constraintEqualToAnchor:self.view.safeAreaLayoutGuide.topAnchor],
        [self.scrollView.leadingAnchor constraintEqualToAnchor:self.view.leadingAnchor],
        [self.scrollView.trailingAnchor constraintEqualToAnchor:self.view.trailingAnchor],
        [self.scrollView.bottomAnchor constraintEqualToAnchor:self.view.bottomAnchor]
    ]];

    self.stack = [[UIStackView alloc] init];
    self.stack.axis = UILayoutConstraintAxisVertical;
    self.stack.spacing = 12;
    self.stack.translatesAutoresizingMaskIntoConstraints = NO;
    [self.scrollView addSubview:self.stack];
    [NSLayoutConstraint activateConstraints:@[
        [self.stack.topAnchor constraintEqualToAnchor:self.scrollView.contentLayoutGuide.topAnchor constant:16],
        [self.stack.leadingAnchor constraintEqualToAnchor:self.scrollView.contentLayoutGuide.leadingAnchor constant:16],
        [self.stack.trailingAnchor constraintEqualToAnchor:self.scrollView.contentLayoutGuide.trailingAnchor constant:-16],
        [self.stack.bottomAnchor constraintEqualToAnchor:self.scrollView.contentLayoutGuide.bottomAnchor constant:-24],
        [self.stack.widthAnchor constraintEqualToAnchor:self.scrollView.frameLayoutGuide.widthAnchor constant:-32]
    ]];

    self.spinner = [[UIActivityIndicatorView alloc] initWithActivityIndicatorStyle:UIActivityIndicatorViewStyleMedium];
    self.spinner.color = FFHexColor(0x94a3b8);
    self.spinner.translatesAutoresizingMaskIntoConstraints = NO;
    [self.view addSubview:self.spinner];
    [NSLayoutConstraint activateConstraints:@[
        [self.spinner.centerXAnchor constraintEqualToAnchor:self.view.centerXAnchor],
        [self.spinner.centerYAnchor constraintEqualToAnchor:self.view.centerYAnchor]
    ]];
    [self.spinner startAnimating];

    __weak typeof(self) weakSelf = self;
    [[FFAPIClient shared] getApp:self.slug completion:^(id json, NSError *error) {
        __strong typeof(weakSelf) strongSelf = weakSelf;
        if (!strongSelf) return;
        [strongSelf.spinner stopAnimating];
        if (error) {
            [FFUtils showAlertFrom:strongSelf title:@"加载应用失败" message:error.localizedDescription];
            return;
        }
        strongSelf.app = FFDict(json);
        [strongSelf rebuildUI];
        [strongSelf loadHistory];
    }];
}

- (void)dealloc {
    [self.sse cancel];
}

- (UILabel *)sectionTitle:(NSString *)text {
    return [FFUtils labelWithText:text font:[UIFont systemFontOfSize:13 weight:UIFontWeightSemibold] color:FFHexColor(0xcbd5e1)];
}

- (void)clearStack {
    for (UIView *v in [self.stack.arrangedSubviews copy]) {
        [self.stack removeArrangedSubview:v];
        [v removeFromSuperview];
    }
}

- (void)rebuildUI {
    [self clearStack];
    NSDictionary *app = self.app;
    self.title = FFStr(app[@"title"]).length ? FFStr(app[@"title"]) : @"应用运行";

    NSString *category = FFStr(app[@"category"]);
    NSInteger runCount = [app[@"runCount"] integerValue];
    NSString *badgeText = category.length ? [NSString stringWithFormat:@"%@ · %ld 次运行", category, (long)runCount] : [NSString stringWithFormat:@"%ld 次运行", (long)runCount];
    UILabel *badges = [FFUtils labelWithText:badgeText font:[UIFont systemFontOfSize:11.5] color:FFHexColor(0x94a3b8)];
    [self.stack addArrangedSubview:badges];

    UILabel *title = [FFUtils labelWithText:FFStr(app[@"title"]) font:[UIFont systemFontOfSize:22 weight:UIFontWeightBold] color:FFHexColor(0xe2e8f0)];
    [self.stack addArrangedSubview:title];

    NSString *desc = FFStr(app[@"description"]);
    if (desc.length > 0) {
        UILabel *descLabel = [FFUtils labelWithText:desc font:[UIFont systemFontOfSize:13] color:FFHexColor(0x94a3b8)];
        [self.stack addArrangedSubview:descLabel];
    }

    UIButton *remix = [FFUtils buttonWithTitle:@"Remix 到我的工作流" style:@"secondary"];
    [remix addTarget:self action:@selector(remixTapped) forControlEvents:UIControlEventTouchUpInside];
    [self.stack addArrangedSubview:remix];

    [self.stack addArrangedSubview:[self sectionTitle:@"运行应用"]];

    NSMutableArray *entries = [NSMutableArray array];
    NSArray *fields = FFArr(FFDict(app[@"inputSchema"])[@"fields"]);
    if (fields.count == 0) {
        UILabel *noInput = [FFUtils labelWithText:@"该应用没有需要填写的输入参数，直接点击运行即可。" font:[UIFont systemFontOfSize:12.5] color:FFHexColor(0x64748b)];
        [self.stack addArrangedSubview:noInput];
    }
    for (NSDictionary *field in fields) {
        if (![field isKindOfClass:[NSDictionary class]]) continue;
        NSString *key = FFStr(field[@"key"]);
        if (key.length == 0) continue;
        NSString *label = FFStr(field[@"label"]);
        if (label.length == 0) label = key;
        BOOL required = [field[@"required"] boolValue];
        if (required) label = [label stringByAppendingString:@" *"];
        UILabel *fieldLabel = [FFUtils labelWithText:label font:[UIFont systemFontOfSize:12 weight:UIFontWeightMedium] color:FFHexColor(0x94a3b8)];
        [self.stack addArrangedSubview:fieldLabel];
        NSString *type = FFStr(field[@"type"]);
        NSString *defaultValue = FFStr(field[@"default"]);
        NSString *placeholder = FFStr(field[@"placeholder"]);
        UIView *control;
        if ([type isEqualToString:@"textarea"]) {
            UITextView *tv = [[UITextView alloc] init];
            tv.text = defaultValue;
            tv.font = [UIFont systemFontOfSize:13.5];
            tv.textColor = FFHexColor(0xe2e8f0);
            tv.backgroundColor = FFHexColor(0x0a1120);
            tv.layer.cornerRadius = 8;
            tv.layer.borderWidth = 1;
            tv.layer.borderColor = FFHexColor(0x1e2a44).CGColor;
            tv.translatesAutoresizingMaskIntoConstraints = NO;
            [tv.heightAnchor constraintEqualToConstant:76].active = YES;
            control = tv;
        } else {
            UITextField *tf = [FFUtils textFieldWithPlaceholder:placeholder];
            tf.text = defaultValue;
            tf.keyboardType = [type isEqualToString:@"url"] ? UIKeyboardTypeURL : UIKeyboardTypeDefault;
            tf.translatesAutoresizingMaskIntoConstraints = NO;
            [tf.heightAnchor constraintEqualToConstant:42].active = YES;
            control = tf;
        }
        [self.stack addArrangedSubview:control];
        [entries addObject:@{@"key": key, @"required": @(required), @"type": type ?: @"text", @"control": control}];
    }
    self.fieldEntries = entries;

    UIButton *runButton = [FFUtils buttonWithTitle:@"▶ 运行应用" style:@"primary"];
    [runButton addTarget:self action:@selector(runTapped) forControlEvents:UIControlEventTouchUpInside];
    self.runButton = runButton;
    [self.stack addArrangedSubview:runButton];

    UIStackView *statusRow = [[UIStackView alloc] init];
    statusRow.axis = UILayoutConstraintAxisHorizontal;
    statusRow.alignment = UIStackViewAlignmentCenter;
    statusRow.spacing = 8;
    UILabel *statusLabel = [FFUtils labelWithText:self.runStatusText font:[UIFont systemFontOfSize:13 weight:UIFontWeightSemibold] color:FFHexColor(0xcbd5e1)];
    statusLabel.numberOfLines = 0;
    self.runStatusLabel = statusLabel;
    [statusRow addArrangedSubview:statusLabel];
    UIView *sp = [[UIView alloc] init];
    [sp setContentHuggingPriority:UILayoutPriorityDefaultLow forAxis:UILayoutConstraintAxisHorizontal];
    [statusRow addArrangedSubview:sp];
    UIButton *cancel = [FFUtils buttonWithTitle:@"取消运行" style:@"danger"];
    cancel.titleLabel.font = [UIFont systemFontOfSize:12 weight:UIFontWeightSemibold];
    cancel.hidden = !self.running;
    [cancel addTarget:self action:@selector(cancelTapped) forControlEvents:UIControlEventTouchUpInside];
    self.cancelButton = cancel;
    [statusRow addArrangedSubview:cancel];
    [self.stack addArrangedSubview:statusRow];

    UILabel *errorLabel = [FFUtils labelWithText:self.runError ?: @"" font:[UIFont systemFontOfSize:12.5] color:FFHexColor(0xfca5a5)];
    errorLabel.hidden = self.runError.length == 0;
    self.runErrorLabel = errorLabel;
    [self.stack addArrangedSubview:errorLabel];

    [self.stack addArrangedSubview:[self sectionTitle:@"运行结果"]];
    self.resultsView = [[FFResultView alloc] init];
    self.resultsView.translatesAutoresizingMaskIntoConstraints = NO;
    [self.resultsView setResults:@[]];
    [self.stack addArrangedSubview:self.resultsView];

    [self.stack addArrangedSubview:[self sectionTitle:@"我的运行记录"]];
    UILabel *history = [FFUtils labelWithText:@"加载中…" font:[UIFont systemFontOfSize:12] color:FFHexColor(0x94a3b8)];
    self.historyLabel = history;
    [self.stack addArrangedSubview:history];

    [self updateRunUI];
}

- (NSString *)runStatusText {
    if (self.runStatus.length == 0) return @"未运行";
    NSDictionary *labels = @{
        @"queued": @"排队中",
        @"running": @"运行中",
        @"succeeded": @"运行成功",
        @"failed": @"运行失败",
        @"canceled": @"已取消"
    };
    return labels[self.runStatus] ?: self.runStatus;
}

- (void)updateRunUI {
    if (self.runStatusLabel) self.runStatusLabel.text = self.runStatusText;
    if (self.runErrorLabel) {
        self.runErrorLabel.text = self.runError ?: @"";
        self.runErrorLabel.hidden = self.runError.length == 0;
    }
    if (self.cancelButton) self.cancelButton.hidden = !self.running;
    if (self.runButton) {
        self.runButton.enabled = !self.running;
        [self.runButton setTitle:self.running ? @"运行中…" : @"▶ 运行应用" forState:UIControlStateNormal];
    }
}

- (void)loadHistory {
    __weak typeof(self) weakSelf = self;
    [[FFAPIClient shared] listAppRuns:self.slug completion:^(id json, NSError *error) {
        __strong typeof(weakSelf) strongSelf = weakSelf;
        if (!strongSelf || !strongSelf.historyLabel) return;
        if (error) {
            strongSelf.historyLabel.text = @"运行记录加载失败";
            return;
        }
        NSArray *runs = FFArr(FFDict(json)[@"runs"]);
        if (runs.count == 0) {
            strongSelf.historyLabel.text = @"暂无运行记录";
            return;
        }
        NSMutableArray *lines = [NSMutableArray array];
        NSInteger max = MIN((NSInteger)runs.count, 8);
        for (NSInteger i = 0; i < max; i++) {
            NSDictionary *r = runs[i];
            if (![r isKindOfClass:[NSDictionary class]]) continue;
            [lines addObject:[NSString stringWithFormat:@"• %@ · %@", FFStr(r[@"status"]), FFFormatDate(FFStr(r[@"createdAt"]))]];
        }
        strongSelf.historyLabel.text = [lines componentsJoinedByString:@"\n"];
    }];
}

- (void)runTapped {
    if (self.running) return;
    [self.view endEditing:YES];
    NSMutableDictionary *inputs = [NSMutableDictionary dictionary];
    for (NSDictionary *entry in self.fieldEntries) {
        NSString *key = FFStr(entry[@"key"]);
        id control = entry[@"control"];
        NSString *value = @"";
        if ([control isKindOfClass:[UITextView class]]) value = ((UITextView *)control).text ?: @"";
        else if ([control isKindOfClass:[UITextField class]]) value = ((UITextField *)control).text ?: @"";
        value = [value stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
        if ([entry[@"required"] boolValue] && value.length == 0) {
            [FFUtils showAlertFrom:self title:@"提示" message:[NSString stringWithFormat:@"请填写「%@」", key]];
            return;
        }
        inputs[key] = value;
    }
    self.runError = nil;
    self.runStatus = @"queued";
    self.running = YES;
    [self.resultsView setResults:@[]];
    [self updateRunUI];

    __weak typeof(self) weakSelf = self;
    [[FFAPIClient shared] runApp:self.slug inputs:inputs completion:^(id json, NSError *error) {
        __strong typeof(weakSelf) strongSelf = weakSelf;
        if (!strongSelf) return;
        if (error) {
            strongSelf.running = NO;
            strongSelf.runStatus = @"failed";
            strongSelf.runError = error.localizedDescription;
            [strongSelf updateRunUI];
            return;
        }
        NSDictionary *run = FFDict(FFDict(json)[@"run"]);
        NSString *runId = FFStr(run[@"id"]);
        strongSelf.runId = runId;
        if (runId.length == 0) {
            strongSelf.running = NO;
            strongSelf.runStatus = @"failed";
            strongSelf.runError = @"创建运行失败";
            [strongSelf updateRunUI];
            return;
        }
        [strongSelf.sse cancel];
        strongSelf.sse = [[FFAPIClient shared] streamRunEvents:runId onEvent:^(NSDictionary *event) {
            __strong typeof(weakSelf) strongSelf2 = weakSelf;
            if (!strongSelf2) return;
            [strongSelf2 handleRunEvent:event];
        } onError:^(NSError *streamError) {
            __strong typeof(weakSelf) strongSelf2 = weakSelf;
            if (!strongSelf2) return;
            strongSelf2.running = NO;
            strongSelf2.runError = streamError.localizedDescription;
            [strongSelf2 updateRunUI];
        } onComplete:^{
        }];
    }];
}

- (void)handleRunEvent:(NSDictionary *)event {
    NSString *type = FFStr(event[@"type"]);
    NSDictionary *data = FFDict(event[@"data"]);
    if ([type isEqualToString:@"run.started"]) {
        self.runStatus = @"running";
    } else if ([type isEqualToString:@"node.progress"]) {
        NSString *msg = FFStr(data[@"message"]);
        if (msg.length > 0 && self.runStatusLabel) {
            self.runStatusLabel.text = [NSString stringWithFormat:@"运行中 · %@", msg];
        }
    } else if ([type isEqualToString:@"run.succeeded"]) {
        self.runStatus = @"succeeded";
        self.running = NO;
        NSArray *results = FFArr(FFDict(data[@"outputs"])[@"results"]);
        [self.resultsView setResults:results];
        [self loadHistory];
    } else if ([type isEqualToString:@"run.failed"]) {
        self.runStatus = @"failed";
        self.running = NO;
        NSString *msg = FFStr(FFDict(data[@"error"])[@"message"]);
        self.runError = msg.length ? msg : @"运行失败";
        [self loadHistory];
    } else if ([type isEqualToString:@"run.canceled"]) {
        self.runStatus = @"canceled";
        self.running = NO;
        [self loadHistory];
    }
    [self updateRunUI];
}

- (void)cancelTapped {
    if (self.runId.length == 0) return;
    __weak typeof(self) weakSelf = self;
    [[FFAPIClient shared] cancelRun:self.runId completion:^(id json, NSError *error) {
        __strong typeof(weakSelf) strongSelf = weakSelf;
        if (!strongSelf) return;
        if (error) [FFUtils showAlertFrom:strongSelf title:@"取消失败" message:error.localizedDescription];
    }];
}

- (void)remixTapped {
    __weak typeof(self) weakSelf = self;
    [[FFAPIClient shared] remixApp:self.slug completion:^(id json, NSError *error) {
        __strong typeof(weakSelf) strongSelf = weakSelf;
        if (!strongSelf) return;
        if (error) {
            [FFUtils showAlertFrom:strongSelf title:@"复制失败" message:error.localizedDescription];
            return;
        }
        NSString *workflowId = FFStr(FFDict(json)[@"id"]);
        EditorViewController *editor = [[EditorViewController alloc] initWithWorkflowId:workflowId];
        editor.hidesBottomBarWhenPushed = YES;
        [strongSelf.navigationController pushViewController:editor animated:YES];
    }];
}

@end
