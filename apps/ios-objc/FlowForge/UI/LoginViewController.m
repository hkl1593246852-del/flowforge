#import "LoginViewController.h"
#import "Core/FFSession.h"
#import "Core/FFAPIClient.h"
#import "Core/FFUtils.h"
#import "SceneDelegate.h"

@interface LoginViewController () <UITextFieldDelegate>
@property (nonatomic, strong) UIScrollView *scrollView;
@property (nonatomic, strong) UIStackView *stack;
@property (nonatomic, strong) UITextField *serverField;
@property (nonatomic, strong) UITextField *emailField;
@property (nonatomic, strong) UITextField *nameField;
@property (nonatomic, strong) UITextField *passwordField;
@property (nonatomic, strong) UITextField *supabaseURLField;
@property (nonatomic, strong) UITextField *supabaseKeyField;
@property (nonatomic, strong) UILabel *supabaseConfigLabel;
@property (nonatomic, strong) UILabel *modeLabel;
@property (nonatomic, strong) UILabel *statusLabel;
@property (nonatomic, strong) UIButton *loginButton;
@property (nonatomic, strong) UIButton *registerButton;
@property (nonatomic, assign) BOOL supabaseMode;
@property (nonatomic, assign) BOOL busy;
@end

@implementation LoginViewController

- (void)viewDidLoad {
    [super viewDidLoad];
    self.view.backgroundColor = FFHexColor(0x070b14);
    self.navigationController.navigationBarHidden = YES;

    self.scrollView = [[UIScrollView alloc] initWithFrame:self.view.bounds];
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
        [self.stack.topAnchor constraintEqualToAnchor:self.scrollView.contentLayoutGuide.topAnchor constant:48],
        [self.stack.leadingAnchor constraintEqualToAnchor:self.scrollView.frameLayoutGuide.leadingAnchor constant:24],
        [self.stack.trailingAnchor constraintEqualToAnchor:self.scrollView.frameLayoutGuide.trailingAnchor constant:-24],
        [self.stack.bottomAnchor constraintEqualToAnchor:self.scrollView.contentLayoutGuide.bottomAnchor constant:-40]
    ]];

    UILabel *logo = [FFUtils labelWithText:@"⚡" font:[UIFont systemFontOfSize:40] color:FFHexColor(0x818cf8)];
    logo.textAlignment = NSTextAlignmentCenter;
    [self.stack addArrangedSubview:logo];

    UILabel *title = [FFUtils labelWithText:@"FlowForge" font:[UIFont systemFontOfSize:28 weight:UIFontWeightBold] color:FFHexColor(0xe2e8f0)];
    title.textAlignment = NSTextAlignmentCenter;
    [self.stack addArrangedSubview:title];

    UILabel *sub = [FFUtils labelWithText:@"AI 工作流节点平台 · 原生 iOS 客户端" font:[UIFont systemFontOfSize:13] color:FFHexColor(0x94a3b8)];
    sub.textAlignment = NSTextAlignmentCenter;
    [self.stack addArrangedSubview:sub];

    [self.stack addArrangedSubview:[self spacer:14]];

    [self.stack addArrangedSubview:[self fieldLabel:@"服务器地址"]];
    self.serverField = [self fieldWithPlaceholder:@"http://localhost:3000/api" secure:NO];
    self.serverField.text = [[FFSession shared] serverURL];
    self.serverField.keyboardType = UIKeyboardTypeURL;
    self.serverField.autocapitalizationType = UITextAutocapitalizationTypeNone;
    [self.stack addArrangedSubview:self.serverField];

    self.modeLabel = [FFUtils labelWithText:@"开发模式登录（输入任意邮箱与昵称）" font:[UIFont systemFontOfSize:12] color:FFHexColor(0x64748b)];
    [self.stack addArrangedSubview:self.modeLabel];

    [self.stack addArrangedSubview:[self fieldLabel:@"邮箱"]];
    self.emailField = [self fieldWithPlaceholder:@"demo@dev.local" secure:NO];
    self.emailField.keyboardType = UIKeyboardTypeEmailAddress;
    self.emailField.text = [[FFSession shared] userEmail];
    [self.stack addArrangedSubview:self.emailField];

    [self.stack addArrangedSubview:[self fieldLabel:@"显示名称"]];
    self.nameField = [self fieldWithPlaceholder:@"体验用户" secure:NO];
    self.nameField.text = [[FFSession shared] userDisplayName];
    [self.stack addArrangedSubview:self.nameField];

    self.passwordField = [self fieldWithPlaceholder:@"密码" secure:YES];
    [self.stack addArrangedSubview:self.passwordField];
    self.registerButton = [FFUtils buttonWithTitle:@"注册新账号（Supabase）" style:@"secondary"];
    [self.registerButton addTarget:self action:@selector(registerTapped) forControlEvents:UIControlEventTouchUpInside];
    [self.stack addArrangedSubview:self.registerButton];

    self.supabaseConfigLabel = [self fieldLabel:@"Supabase 配置"];
    [self.stack addArrangedSubview:self.supabaseConfigLabel];
    self.supabaseURLField = [self fieldWithPlaceholder:@"https://xxx.supabase.co" secure:NO];
    self.supabaseURLField.text = [FFSession shared].supabaseURL;
    self.supabaseURLField.keyboardType = UIKeyboardTypeURL;
    [self.stack addArrangedSubview:self.supabaseURLField];
    self.supabaseKeyField = [self fieldWithPlaceholder:@"Supabase Anon Key" secure:NO];
    self.supabaseKeyField.text = [FFSession shared].supabaseAnonKey;
    [self.stack addArrangedSubview:self.supabaseKeyField];

    self.statusLabel = [FFUtils labelWithText:@"" font:[UIFont systemFontOfSize:12] color:FFHexColor(0xfca5a5)];
    [self.stack addArrangedSubview:self.statusLabel];

    self.loginButton = [FFUtils buttonWithTitle:@"进入工作台" style:@"primary"];
    [self.loginButton addTarget:self action:@selector(loginTapped) forControlEvents:UIControlEventTouchUpInside];
    [self.stack addArrangedSubview:self.loginButton];

    [self.stack addArrangedSubview:[self spacer:8]];
    UILabel *hint = [FFUtils labelWithText:@"提示：开发模式后端默认 AUTH_MODE=dev；正式环境后端设为 supabase 时，此页会切换为 Supabase 邮箱密码登录。真机测试时请把服务器地址改成电脑局域网 IP 或云端 API 地址。" font:[UIFont systemFontOfSize:11.5] color:FFHexColor(0x64748b)];
    [self.stack addArrangedSubview:hint];

    UITapGestureRecognizer *tap = [[UITapGestureRecognizer alloc] initWithTarget:self action:@selector(dismissKeyboard)];
    tap.cancelsTouchesInView = NO;
    [self.view addGestureRecognizer:tap];

    [self applyModeUI];
}

- (void)viewDidAppear:(BOOL)animated {
    [super viewDidAppear:animated];
    self.navigationController.navigationBarHidden = YES;
    [self detectAuthMode];
}

- (UILabel *)fieldLabel:(NSString *)text {
    return [FFUtils labelWithText:text font:[UIFont systemFontOfSize:12 weight:UIFontWeightMedium] color:FFHexColor(0x94a3b8)];
}

- (UITextField *)fieldWithPlaceholder:(NSString *)placeholder secure:(BOOL)secure {
    UITextField *field = [FFUtils textFieldWithPlaceholder:placeholder];
    field.secureTextEntry = secure;
    field.translatesAutoresizingMaskIntoConstraints = NO;
    [field.heightAnchor constraintEqualToConstant:42].active = YES;
    return field;
}

- (UIView *)spacer:(CGFloat)height {
    UIView *v = [[UIView alloc] init];
    v.translatesAutoresizingMaskIntoConstraints = NO;
    [v.heightAnchor constraintEqualToConstant:height].active = YES;
    return v;
}

- (void)dismissKeyboard {
    [self.view endEditing:YES];
}

- (void)applyModeUI {
    BOOL supabase = self.supabaseMode;
    if (supabase) {
        self.modeLabel.text = @"Supabase 登录模式";
        self.nameField.hidden = YES;
        self.passwordField.hidden = NO;
        self.registerButton.hidden = NO;
        self.supabaseConfigLabel.hidden = NO;
        self.supabaseURLField.hidden = NO;
        self.supabaseKeyField.hidden = NO;
    } else {
        self.modeLabel.text = @"开发模式登录（输入任意邮箱与昵称）";
        self.nameField.hidden = NO;
        self.passwordField.hidden = YES;
        self.registerButton.hidden = YES;
        self.supabaseConfigLabel.hidden = YES;
        self.supabaseURLField.hidden = YES;
        self.supabaseKeyField.hidden = YES;
    }
}

- (void)detectAuthMode {
    __weak typeof(self) weakSelf = self;
    [[FFAPIClient shared] healthWithCompletion:^(id json, NSError *error) {
        if (error || ![json isKindOfClass:[NSDictionary class]]) return;
        NSString *mode = FFStr(json[@"authMode"]);
        __strong typeof(weakSelf) strongSelf = weakSelf;
        if (!strongSelf) return;
        strongSelf.supabaseMode = [mode isEqualToString:@"supabase"];
        [strongSelf applyModeUI];
    }];
}

- (void)setStatusText:(NSString *)text color:(UIColor *)color {
    self.statusLabel.text = text ?: @"";
    self.statusLabel.textColor = color ?: FFHexColor(0xfca5a5);
}

- (void)setBusy:(BOOL)busy {
    _busy = busy;
    self.loginButton.enabled = !busy;
    self.registerButton.enabled = !busy;
    [self.loginButton setTitle:busy ? @"处理中…" : @"进入工作台" forState:UIControlStateNormal];
}

- (void)loginTapped {
    if (self.busy) return;
    [self.view endEditing:YES];
    FFSession *session = [FFSession shared];
    session.serverURL = [self.serverField.text stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
    if (session.serverURL.length == 0) session.serverURL = @"http://localhost:3000/api";
    [session save];
    [self setStatusText:@"" color:nil];

    if (self.supabaseMode) {
        NSString *email = [self.emailField.text stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
        NSString *password = self.passwordField.text ?: @"";
        if (email.length == 0 || password.length == 0) {
            [self setStatusText:@"请输入邮箱与密码" color:nil];
            return;
        }
        session.supabaseURL = [self.supabaseURLField.text stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
        session.supabaseAnonKey = [self.supabaseKeyField.text stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
        [session save];
        [self setBusy:YES];
        __weak typeof(self) weakSelf = self;
        [[FFAPIClient shared] supabaseSignInWithEmail:email password:password completion:^(id json, NSError *error) {
            __strong typeof(weakSelf) strongSelf = weakSelf;
            if (!strongSelf) return;
            if (error) {
                [strongSelf setBusy:NO];
                [strongSelf setStatusText:error.localizedDescription color:nil];
                return;
            }
            NSDictionary *dict = FFDict(json);
            NSString *token = FFStr(dict[@"access_token"]);
            NSDictionary *user = FFDict(dict[@"user"]);
            if (token.length == 0) {
                [strongSelf setBusy:NO];
                [strongSelf setStatusText:@"登录响应缺少 access_token" color:nil];
                return;
            }
            session.authMode = @"supabase";
            session.accessToken = token;
            session.userEmail = FFStr(user[@"email"]).length ? FFStr(user[@"email"]) : email;
            NSDictionary *meta = FFDict(user[@"user_metadata"]);
            NSString *name = FFStr(meta[@"full_name"]);
            session.userDisplayName = name.length ? name : [email componentsSeparatedByString:@"@"].firstObject;
            [session save];
            [[FFAPIClient shared] updateMeWithDisplayName:session.userDisplayName completion:^(id meJson, NSError *meError) {
                [strongSelf setBusy:NO];
                [SceneDelegate reloadRootViewController];
            }];
        }];
        return;
    }

    NSString *email = [self.emailField.text stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
    if (email.length == 0) email = @"demo@dev.local";
    NSString *name = [self.nameField.text stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
    if (name.length == 0) name = [email componentsSeparatedByString:@"@"].firstObject;

    NSCharacterSet *allowed = [NSCharacterSet characterSetWithCharactersInString:@"abcdefghijklmnopqrstuvwxyz0123456789"];
    NSMutableString *slug = [NSMutableString string];
    BOOL lastUnderscore = NO;
    for (NSUInteger i = 0; i < MIN(email.lowercaseString.length, (NSUInteger)40); i++) {
        unichar c = [email.lowercaseString characterAtIndex:i];
        if ([allowed characterIsMember:c]) {
            [slug appendFormat:@"%C", c];
            lastUnderscore = NO;
        } else if (!lastUnderscore) {
            [slug appendString:@"_"];
            lastUnderscore = YES;
        }
    }
    if (slug.length == 0) slug = [NSMutableString stringWithString:@"user"];
    session.authMode = @"dev";
    session.devUserId = [NSString stringWithFormat:@"dev_%@", slug];
    session.devEmail = email.lowercaseString;
    session.devDisplayName = name;
    session.userEmail = email.lowercaseString;
    session.userDisplayName = name;
    [session save];

    [self setBusy:YES];
    __weak typeof(self) weakSelf = self;
    [[FFAPIClient shared] updateMeWithDisplayName:name completion:^(id json, NSError *error) {
        __strong typeof(weakSelf) strongSelf = weakSelf;
        [strongSelf setBusy:NO];
        [SceneDelegate reloadRootViewController];
    }];
}

- (void)registerTapped {
    if (self.busy) return;
    [self.view endEditing:YES];
    FFSession *session = [FFSession shared];
    session.supabaseURL = [self.supabaseURLField.text stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
    session.supabaseAnonKey = [self.supabaseKeyField.text stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
    [session save];
    NSString *email = [self.emailField.text stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
    NSString *password = self.passwordField.text ?: @"";
    if (email.length == 0 || password.length < 6) {
        [self setStatusText:@"请输入邮箱和至少 6 位密码" color:nil];
        return;
    }
    [self setBusy:YES];
    __weak typeof(self) weakSelf = self;
    [[FFAPIClient shared] supabaseSignUpWithEmail:email password:password name:self.nameField.text completion:^(id json, NSError *error) {
        __strong typeof(weakSelf) strongSelf = weakSelf;
        if (!strongSelf) return;
        [strongSelf setBusy:NO];
        if (error) {
            [strongSelf setStatusText:error.localizedDescription color:nil];
        } else {
            [strongSelf setStatusText:@"注册成功，请点击「进入工作台」登录（如开启邮箱验证需先验证）" color:FFHexColor(0x86efac)];
        }
    }];
}

- (BOOL)textFieldShouldReturn:(UITextField *)textField {
    [textField resignFirstResponder];
    return YES;
}

@end
