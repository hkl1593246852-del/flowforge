#import "ProfileViewController.h"
#import "Core/FFSession.h"
#import "Core/FFAPIClient.h"
#import "Core/FFUtils.h"
#import "SceneDelegate.h"

@interface ProfileViewController ()
@property (nonatomic, strong) UITextField *nameField;
@property (nonatomic, strong) UILabel *infoLabel;
@end

@implementation ProfileViewController

- (void)viewDidLoad {
    [super viewDidLoad];
    self.title = @"我的";
    self.view.backgroundColor = FFHexColor(0x070b14);

    UIStackView *stack = [[UIStackView alloc] init];
    stack.axis = UILayoutConstraintAxisVertical;
    stack.spacing = 14;
    stack.translatesAutoresizingMaskIntoConstraints = NO;
    [self.view addSubview:stack];
    [NSLayoutConstraint activateConstraints:@[
        [stack.topAnchor constraintEqualToAnchor:self.view.safeAreaLayoutGuide.topAnchor constant:24],
        [stack.leadingAnchor constraintEqualToAnchor:self.view.leadingAnchor constant:20],
        [stack.trailingAnchor constraintEqualToAnchor:self.view.trailingAnchor constant:-20]
    ]];

    FFSession *session = [FFSession shared];
    UILabel *title = [FFUtils labelWithText:@"账号信息" font:[UIFont systemFontOfSize:17 weight:UIFontWeightSemibold] color:FFHexColor(0xe2e8f0)];
    [stack addArrangedSubview:title];

    self.infoLabel = [FFUtils labelWithText:[NSString stringWithFormat:@"邮箱：%@\n认证模式：%@\n服务器：%@", session.userEmail.length ? session.userEmail : @"—", session.authMode, session.normalizedServerURL] font:[UIFont systemFontOfSize:12.5] color:FFHexColor(0x94a3b8)];
    [stack addArrangedSubview:self.infoLabel];

    UILabel *nameLabel = [FFUtils labelWithText:@"显示名称" font:[UIFont systemFontOfSize:12 weight:UIFontWeightMedium] color:FFHexColor(0x94a3b8)];
    [stack addArrangedSubview:nameLabel];

    self.nameField = [FFUtils textFieldWithPlaceholder:@"显示名称"];
    self.nameField.text = session.userDisplayName;
    self.nameField.translatesAutoresizingMaskIntoConstraints = NO;
    [self.nameField.heightAnchor constraintEqualToConstant:42].active = YES;
    [stack addArrangedSubview:self.nameField];

    UIButton *save = [FFUtils buttonWithTitle:@"保存名称" style:@"secondary"];
    [save addTarget:self action:@selector(saveTapped) forControlEvents:UIControlEventTouchUpInside];
    [stack addArrangedSubview:save];

    UIButton *logout = [FFUtils buttonWithTitle:@"退出登录" style:@"danger"];
    [logout addTarget:self action:@selector(logoutTapped) forControlEvents:UIControlEventTouchUpInside];
    [stack addArrangedSubview:logout];
}

- (void)saveTapped {
    NSString *name = [self.nameField.text stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
    if (name.length == 0) {
        [FFUtils showAlertFrom:self title:@"提示" message:@"请输入显示名称"];
        return;
    }
    __weak typeof(self) weakSelf = self;
    [[FFAPIClient shared] updateMeWithDisplayName:name completion:^(id json, NSError *error) {
        __strong typeof(weakSelf) strongSelf = weakSelf;
        if (!strongSelf) return;
        if (error) {
            [FFUtils showAlertFrom:strongSelf title:@"保存失败" message:error.localizedDescription];
            return;
        }
        [FFSession shared].userDisplayName = name;
        [FFSession shared].devDisplayName = name;
        [[FFSession shared] save];
        [FFUtils showAlertFrom:strongSelf title:@"已保存" message:@"显示名称已更新"];
    }];
}

- (void)logoutTapped {
    UIAlertController *alert = [UIAlertController alertControllerWithTitle:@"退出登录" message:@"确定要退出当前账号吗？" preferredStyle:UIAlertControllerStyleAlert];
    [alert addAction:[UIAlertAction actionWithTitle:@"取消" style:UIAlertActionStyleCancel handler:nil]];
    [alert addAction:[UIAlertAction actionWithTitle:@"退出" style:UIAlertActionStyleDestructive handler:^(UIAlertAction *action) {
        [[FFSession shared] clear];
        [SceneDelegate reloadRootViewController];
    }]];
    [self presentViewController:alert animated:YES completion:nil];
}

@end
