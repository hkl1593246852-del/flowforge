#import "PublishViewController.h"
#import "Core/FFAPIClient.h"
#import "Core/FFUtils.h"

@interface PublishViewController () <UITextViewDelegate>
@property (nonatomic, copy) NSString *workflowId;
@property (nonatomic, copy) NSString *defaultTitle;
@property (nonatomic, copy) NSString *defaultDescription;
@property (nonatomic, copy) void (^onPublished)(NSDictionary *app);
@property (nonatomic, strong) UITextField *titleField;
@property (nonatomic, strong) UITextView *descView;
@property (nonatomic, strong) UITextField *categoryField;
@property (nonatomic, strong) UITextField *slugField;
@property (nonatomic, strong) UIButton *publishButton;
@property (nonatomic, assign) BOOL busy;
@property (nonatomic, assign) BOOL published;
@end

@implementation PublishViewController

- (instancetype)initWithWorkflowId:(NSString *)workflowId
                      defaultTitle:(NSString *)title
                defaultDescription:(NSString *)description
                       onPublished:(void (^)(NSDictionary *))onPublished {
    self = [super initWithNibName:nil bundle:nil];
    if (self) {
        _workflowId = [workflowId copy];
        _defaultTitle = [title copy];
        _defaultDescription = [description copy];
        _onPublished = [onPublished copy];
    }
    return self;
}

- (void)viewDidLoad {
    [super viewDidLoad];
    self.title = @"发布为应用";
    self.view.backgroundColor = FFHexColor(0x070b14);
    self.navigationItem.leftBarButtonItem = [[UIBarButtonItem alloc] initWithTitle:@"取消" style:UIBarButtonItemStylePlain target:self action:@selector(cancelTapped)];

    UIScrollView *scroll = [[UIScrollView alloc] init];
    scroll.translatesAutoresizingMaskIntoConstraints = NO;
    scroll.keyboardDismissMode = UIScrollViewKeyboardDismissModeOnDrag;
    [self.view addSubview:scroll];
    [NSLayoutConstraint activateConstraints:@[
        [scroll.topAnchor constraintEqualToAnchor:self.view.safeAreaLayoutGuide.topAnchor],
        [scroll.leadingAnchor constraintEqualToAnchor:self.view.leadingAnchor],
        [scroll.trailingAnchor constraintEqualToAnchor:self.view.trailingAnchor],
        [scroll.bottomAnchor constraintEqualToAnchor:self.view.bottomAnchor]
    ]];

    UIStackView *stack = [[UIStackView alloc] init];
    stack.axis = UILayoutConstraintAxisVertical;
    stack.spacing = 10;
    stack.translatesAutoresizingMaskIntoConstraints = NO;
    [scroll addSubview:stack];
    [NSLayoutConstraint activateConstraints:@[
        [stack.topAnchor constraintEqualToAnchor:scroll.contentLayoutGuide.topAnchor constant:16],
        [stack.leadingAnchor constraintEqualToAnchor:scroll.contentLayoutGuide.leadingAnchor constant:18],
        [stack.trailingAnchor constraintEqualToAnchor:scroll.contentLayoutGuide.trailingAnchor constant:-18],
        [stack.bottomAnchor constraintEqualToAnchor:scroll.contentLayoutGuide.bottomAnchor constant:-24],
        [stack.widthAnchor constraintEqualToAnchor:scroll.frameLayoutGuide.widthAnchor constant:-36]
    ]];

    UILabel *hint = [FFUtils labelWithText:@"发布时会为当前工作流保存版本快照；所有「输入」类节点会自动映射为表单字段，「输出展示」节点作为结果展示。" font:[UIFont systemFontOfSize:12] color:FFHexColor(0x94a3b8)];
    [stack addArrangedSubview:hint];

    [stack addArrangedSubview:[self fieldLabel:@"应用标题"]];
    self.titleField = [self fieldWithPlaceholder:@"例如：文案生成器"];
    self.titleField.text = self.defaultTitle;
    [stack addArrangedSubview:self.titleField];

    [stack addArrangedSubview:[self fieldLabel:@"应用描述"]];
    self.descView = [[UITextView alloc] init];
    self.descView.text = self.defaultDescription;
    self.descView.delegate = self;
    self.descView.font = [UIFont systemFontOfSize:13.5];
    self.descView.textColor = FFHexColor(0xe2e8f0);
    self.descView.backgroundColor = FFHexColor(0x0a1120);
    self.descView.layer.cornerRadius = 8;
    self.descView.layer.borderWidth = 1;
    self.descView.layer.borderColor = FFHexColor(0x1e2a44).CGColor;
    self.descView.translatesAutoresizingMaskIntoConstraints = NO;
    [self.descView.heightAnchor constraintEqualToConstant:80].active = YES;
    [stack addArrangedSubview:self.descView];

    [stack addArrangedSubview:[self fieldLabel:@"分类"]];
    self.categoryField = [self fieldWithPlaceholder:@"文本 / 图像 / 视频 / 综合 / 其他"];
    self.categoryField.text = @"文本";
    [stack addArrangedSubview:self.categoryField];

    [stack addArrangedSubview:[self fieldLabel:@"访问 slug（可选，字母数字连字符）"]];
    self.slugField = [self fieldWithPlaceholder:@"留空自动生成"];
    [stack addArrangedSubview:self.slugField];

    self.publishButton = [FFUtils buttonWithTitle:@"发布应用" style:@"primary"];
    [self.publishButton addTarget:self action:@selector(publishTapped) forControlEvents:UIControlEventTouchUpInside];
    [stack addArrangedSubview:self.publishButton];

    UILabel *note = [FFUtils labelWithText:@"发布后普通用户可在应用市场找到该应用，无需接触节点即可填写表单运行。" font:[UIFont systemFontOfSize:11.5] color:FFHexColor(0x64748b)];
    [stack addArrangedSubview:note];
}

- (UILabel *)fieldLabel:(NSString *)text {
    return [FFUtils labelWithText:text font:[UIFont systemFontOfSize:12 weight:UIFontWeightMedium] color:FFHexColor(0x94a3b8)];
}

- (UITextField *)fieldWithPlaceholder:(NSString *)placeholder {
    UITextField *field = [FFUtils textFieldWithPlaceholder:placeholder];
    field.translatesAutoresizingMaskIntoConstraints = NO;
    [field.heightAnchor constraintEqualToConstant:42].active = YES;
    return field;
}

- (void)cancelTapped {
    if (self.published) {
        [self dismissViewControllerAnimated:YES completion:nil];
        return;
    }
    [self dismissViewControllerAnimated:YES completion:nil];
}

- (void)publishTapped {
    if (self.busy) return;
    [self.view endEditing:YES];
    NSString *title = [self.titleField.text stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
    if (title.length == 0) {
        [FFUtils showAlertFrom:self title:@"提示" message:@"请输入应用标题"];
        return;
    }
    NSMutableDictionary *dto = [NSMutableDictionary dictionary];
    dto[@"workflowId"] = self.workflowId;
    dto[@"title"] = title;
    dto[@"description"] = self.descView.text ?: @"";
    NSString *category = [self.categoryField.text stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
    if (category.length > 0) dto[@"category"] = category;
    NSString *slug = [self.slugField.text stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
    if (slug.length > 0) dto[@"slug"] = slug;

    self.busy = YES;
    self.publishButton.enabled = NO;
    [self.publishButton setTitle:@"发布中…" forState:UIControlStateNormal];
    __weak typeof(self) weakSelf = self;
    [[FFAPIClient shared] createApp:dto completion:^(id json, NSError *error) {
        __strong typeof(weakSelf) strongSelf = weakSelf;
        if (!strongSelf) return;
        if (error) {
            [strongSelf finishWithError:error];
            return;
        }
        NSDictionary *app = FFDict(json);
        NSString *appId = FFStr(app[@"id"]);
        [[FFAPIClient shared] publishApp:appId completion:^(id pubJson, NSError *pubError) {
            __strong typeof(weakSelf) strongSelf2 = weakSelf;
            if (!strongSelf2) return;
            if (pubError) {
                [strongSelf2 finishWithError:pubError];
                return;
            }
            strongSelf2.busy = NO;
            strongSelf2.published = YES;
            strongSelf2.publishButton.enabled = YES;
            [strongSelf2.publishButton setTitle:@"已发布" forState:UIControlStateNormal];
            NSDictionary *publishedApp = FFDict(pubJson);
            if (strongSelf2.onPublished) strongSelf2.onPublished(publishedApp);
            NSString *slug = FFStr(publishedApp[@"slug"]);
            UIAlertController *alert = [UIAlertController alertControllerWithTitle:@"发布成功 🎉" message:[NSString stringWithFormat:@"应用已上架，访问路径：/apps/%@", slug] preferredStyle:UIAlertControllerStyleAlert];
            [alert addAction:[UIAlertAction actionWithTitle:@"完成" style:UIAlertActionStyleDefault handler:^(UIAlertAction *action) {
                [strongSelf2 dismissViewControllerAnimated:YES completion:nil];
            }]];
            [strongSelf2 presentViewController:alert animated:YES completion:nil];
        }];
    }];
}

- (void)finishWithError:(NSError *)error {
    self.busy = NO;
    self.publishButton.enabled = YES;
    [self.publishButton setTitle:@"发布应用" forState:UIControlStateNormal];
    NSString *msg = error.localizedDescription;
    NSArray *issues = error.userInfo[@"issues"];
    if ([issues isKindOfClass:[NSArray class]] && issues.count > 0) {
        NSMutableArray *lines = [NSMutableArray arrayWithObject:msg];
        for (NSDictionary *issue in issues) {
            if ([issue isKindOfClass:[NSDictionary class]]) {
                [lines addObject:[NSString stringWithFormat:@"• %@", FFStr(issue[@"message"])]];
            }
        }
        msg = [lines componentsJoinedByString:@"\n"];
    }
    [FFUtils showAlertFrom:self title:@"发布失败" message:msg];
}

@end
