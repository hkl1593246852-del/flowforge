#import "NodePackageFormViewController.h"
#import "Core/FFAPIClient.h"
#import "Core/FFUtils.h"

@interface NodePackageFormViewController () <UITextViewDelegate>
@property (nonatomic, strong) UITextField *nameField;
@property (nonatomic, strong) UITextField *versionField;
@property (nonatomic, strong) UITextField *descField;
@property (nonatomic, strong) UITextView *jsonView;
@property (nonatomic, strong) UIButton *createButton;
@property (nonatomic, assign) BOOL busy;
@end

@implementation NodePackageFormViewController

- (void)viewDidLoad {
    [super viewDidLoad];
    self.title = @"新建节点包";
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
        [stack.leadingAnchor constraintEqualToAnchor:scroll.contentLayoutGuide.leadingAnchor constant:16],
        [stack.trailingAnchor constraintEqualToAnchor:scroll.contentLayoutGuide.trailingAnchor constant:-16],
        [stack.bottomAnchor constraintEqualToAnchor:scroll.contentLayoutGuide.bottomAnchor constant:-24],
        [stack.widthAnchor constraintEqualToAnchor:scroll.frameLayoutGuide.widthAnchor constant:-32]
    ]];

    UILabel *hint = [FFUtils labelWithText:@"声明式 HTTP 节点：配置请求地址、模板变量 {{inputs.xxx}} / {{params.xxx}} 与响应字段映射。创建后需在列表中点击「发布」，节点才会出现在画布节点库中。" font:[UIFont systemFontOfSize:12] color:FFHexColor(0x94a3b8)];
    [stack addArrangedSubview:hint];

    [stack addArrangedSubview:[self fieldLabel:@"名称"]];
    self.nameField = [self fieldWithPlaceholder:@"my-tools" text:@"my-tools"];
    [stack addArrangedSubview:self.nameField];

    [stack addArrangedSubview:[self fieldLabel:@"版本"]];
    self.versionField = [self fieldWithPlaceholder:@"1.0.0" text:@"1.0.0"];
    [stack addArrangedSubview:self.versionField];

    [stack addArrangedSubview:[self fieldLabel:@"描述"]];
    self.descField = [self fieldWithPlaceholder:@"节点包描述" text:@"我的自定义节点包"];
    [stack addArrangedSubview:self.descField];

    [stack addArrangedSubview:[self fieldLabel:@"节点定义清单（JSON）"]];
    self.jsonView = [[UITextView alloc] init];
    self.jsonView.text = [self exampleManifestJSON];
    self.jsonView.font = [UIFont monospacedSystemFontOfSize:11.5 weight:UIFontWeightRegular];
    self.jsonView.textColor = FFHexColor(0xe2e8f0);
    self.jsonView.backgroundColor = FFHexColor(0x0a1120);
    self.jsonView.layer.cornerRadius = 8;
    self.jsonView.layer.borderWidth = 1;
    self.jsonView.layer.borderColor = FFHexColor(0x1e2a44).CGColor;
    self.jsonView.delegate = self;
    self.jsonView.autocapitalizationType = UITextAutocapitalizationTypeNone;
    self.jsonView.autocorrectionType = UITextAutocorrectionTypeNo;
    self.jsonView.translatesAutoresizingMaskIntoConstraints = NO;
    [self.jsonView.heightAnchor constraintEqualToConstant:360].active = YES;
    [stack addArrangedSubview:self.jsonView];

    self.createButton = [FFUtils buttonWithTitle:@"创建节点包" style:@"primary"];
    [self.createButton addTarget:self action:@selector(createTapped) forControlEvents:UIControlEventTouchUpInside];
    [stack addArrangedSubview:self.createButton];

    UILabel *note = [FFUtils labelWithText:@"本地联调允许 http 与内网地址；生产环境（NODE_ENV=production 或 ALLOW_PRIVATE_NODE_URLS=false）仅允许 https 且会拦截内网/回环地址。" font:[UIFont systemFontOfSize:11.5] color:FFHexColor(0x64748b)];
    [stack addArrangedSubview:note];
}

- (UILabel *)fieldLabel:(NSString *)text {
    return [FFUtils labelWithText:text font:[UIFont systemFontOfSize:12 weight:UIFontWeightMedium] color:FFHexColor(0x94a3b8)];
}

- (UITextField *)fieldWithPlaceholder:(NSString *)placeholder text:(NSString *)text {
    UITextField *field = [FFUtils textFieldWithPlaceholder:placeholder];
    field.text = text;
    field.translatesAutoresizingMaskIntoConstraints = NO;
    [field.heightAnchor constraintEqualToConstant:42].active = YES;
    return field;
}

- (NSString *)exampleManifestJSON {
    NSDictionary *manifest = @{
        @"name": @"my-tools",
        @"version": @"1.0.0",
        @"description": @"示例自定义节点包",
        @"nodes": @[
            @{
                @"id": @"echo",
                @"title": @"HTTP Echo",
                @"description": @"POST 文本并返回结果",
                @"category": @"transform",
                @"inputs": @[@{@"name": @"text", @"type": @"text", @"title": @"输入文本", @"required": @YES}],
                @"outputs": @[@{@"name": @"text", @"type": @"text", @"title": @"返回文本"}],
                @"params": @[],
                @"runtime": @{
                    @"type": @"http",
                    @"url": @"https://httpbin.org/anything",
                    @"method": @"POST",
                    @"headers": @{@"Content-Type": @"application/json"},
                    @"bodyTemplate": @{@"text": @"{{inputs.text}}"},
                    @"responseMap": @{@"text": @"json.text"},
                    @"timeoutMs": @30000
                }
            }
        ]
    };
    NSData *data = [NSJSONSerialization dataWithJSONObject:manifest options:NSJSONWritingPrettyPrinted error:nil];
    if (!data) return @"{}";
    return [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding] ?: @"{}";
}

- (void)cancelTapped {
    [self.navigationController popViewControllerAnimated:YES];
}

- (void)createTapped {
    if (self.busy) return;
    [self.view endEditing:YES];
    NSError *jsonError = nil;
    id parsed = FFJSONParse(self.jsonView.text ?: @"", &jsonError);
    if (![parsed isKindOfClass:[NSDictionary class]]) {
        [FFUtils showAlertFrom:self title:@"JSON 解析失败" message:@"节点定义清单必须是合法的 JSON 对象"];
        return;
    }
    NSMutableDictionary *dto = [parsed mutableCopy];
    NSString *name = [self.nameField.text stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
    NSString *version = [self.versionField.text stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
    NSString *desc = [self.descField.text stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
    if (name.length > 0) dto[@"name"] = name;
    if (version.length > 0) dto[@"version"] = version;
    if (desc.length > 0) dto[@"description"] = desc;

    self.busy = YES;
    self.createButton.enabled = NO;
    [self.createButton setTitle:@"创建中…" forState:UIControlStateNormal];
    __weak typeof(self) weakSelf = self;
    [[FFAPIClient shared] createNodePackage:dto completion:^(id json, NSError *error) {
        __strong typeof(weakSelf) strongSelf = weakSelf;
        if (!strongSelf) return;
        strongSelf.busy = NO;
        strongSelf.createButton.enabled = YES;
        [strongSelf.createButton setTitle:@"创建节点包" forState:UIControlStateNormal];
        if (error) {
            [FFUtils showAlertFrom:strongSelf title:@"创建失败" message:error.localizedDescription];
            return;
        }
        NSString *pkgName = FFStr(FFDict(FFDict(json)[@"package"])[@"name"]);
        if (strongSelf.onCreated) strongSelf.onCreated();
        UIAlertController *alert = [UIAlertController alertControllerWithTitle:@"创建成功" message:[NSString stringWithFormat:@"节点包「%@」已创建为草稿。点击列表中的「发布」后，节点将出现在画布节点库中。", pkgName] preferredStyle:UIAlertControllerStyleAlert];
        [alert addAction:[UIAlertAction actionWithTitle:@"好的" style:UIAlertActionStyleDefault handler:^(UIAlertAction *action) {
            [strongSelf.navigationController popViewControllerAnimated:YES];
        }]];
        [strongSelf presentViewController:alert animated:YES completion:nil];
    }];
}

@end
